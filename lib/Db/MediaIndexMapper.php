<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use OCA\ProofingGallery\Domain\MediaSort;
use OCA\ProofingGallery\Dto\MediaIndexQuery;
use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\ICompositeExpression;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** @extends QBMapper<MediaIndex> */
final class MediaIndexMapper extends QBMapper {
	public function __construct(IDBConnection $db) {
		parent::__construct($db, 'proofing_media_index', MediaIndex::class);
	}

	/** @return list<MediaIndex> */
	public function page(
		MediaIndexQuery $query,
		string|int|null $afterValue = null,
		?int $afterFileId = null,
		bool $before = false,
		int $offset = 0,
	): array {
		$naturalDirection = $query->sortDirection === 'desc' ? 'DESC' : 'ASC';
		$direction = $before ? ($naturalDirection === 'ASC' ? 'DESC' : 'ASC') : $naturalDirection;
		$comparison = $direction === 'ASC' ? 'gt' : 'lt';
		$sortColumn = $this->sortColumn($query);
		$qb = $this->filteredQuery($query);
		$this->order($qb, $query, $direction, $before);
		$qb->select('m.*')->setMaxResults($query->limit);
		if ($afterFileId === null && !$before) $qb->setFirstResult(max(0, $offset));
		if ($afterFileId !== null) {
			$fileCondition = $qb->expr()->{$comparison}('m.file_id', $qb->createNamedParameter($afterFileId, IQueryBuilder::PARAM_INT));
			if ($query->sortBy === 'capturedAt' && $afterValue === null) {
				$valueCondition = $fileCondition;
			} else {
				$valueType = $query->sortBy === 'name' ? IQueryBuilder::PARAM_LOB : IQueryBuilder::PARAM_INT;
				$valueCondition = $qb->expr()->orX(
					$qb->expr()->{$comparison}($sortColumn, $qb->createNamedParameter($afterValue, $valueType)),
					$qb->expr()->andX($qb->expr()->eq($sortColumn, $qb->createNamedParameter($afterValue, $valueType)), $fileCondition),
				);
			}
			if ($query->sortBy === 'capturedAt') {
				$bucket = (int)($afterValue === null);
				$bucketComparison = $before ? 'lt' : 'gt';
				$valueCondition = $qb->expr()->orX(
					$qb->expr()->{$bucketComparison}('m.capture_missing', $qb->createNamedParameter($bucket, IQueryBuilder::PARAM_INT)),
					$qb->expr()->andX($qb->expr()->eq('m.capture_missing', $qb->createNamedParameter($bucket, IQueryBuilder::PARAM_INT)), $valueCondition),
				);
			}
			$qb->andWhere($valueCondition);
		}
		$entities = $this->findEntities($qb);
		return $before ? array_reverse($entities) : $entities;
	}

	public function positionOf(MediaIndexQuery $query, int $fileId): ?int {
		$qb = $this->filteredQuery($query);
		$qb->select('m.file_id');
		$this->order($qb, $query, $query->sortDirection === 'desc' ? 'DESC' : 'ASC');
		$position = 0;
		$result = $qb->executeQuery();
		while (($value = $result->fetchOne()) !== false) {
			if ((int)$value === $fileId) {
				$result->closeCursor();
				return $position;
			}
			$position++;
		}
		$result->closeCursor();
		return null;
	}

	private function sortColumn(MediaIndexQuery $query): string {
		return match ($query->sortBy) {
			'modified' => 'm.mtime', 'size' => 'm.size', 'capturedAt' => 'm.captured_at', default => 'm.natural_name',
		};
	}

	private function order(IQueryBuilder $qb, MediaIndexQuery $query, string $direction, bool $before = false): void {
		if ($query->sortBy === 'capturedAt') $qb->orderBy('m.capture_missing', $before ? 'DESC' : 'ASC');
		$qb->addOrderBy($this->sortColumn($query), $direction)->addOrderBy('m.file_id', $direction);
	}

	public function countFiltered(MediaIndexQuery $query): int {
		$qb = $this->filteredQuery($query);
		$qb->select($qb->func()->count('m.id'));
		return (int)QueryResult::value($qb->executeQuery());
	}

	/**
	 * Indexed images the photographer picked or rated three stars or more, best first: picks, then
	 * rating, then file id. These make a better automatic cover than the first file of the folder.
	 *
	 * @return list<int>
	 */
	public function bestCulledImageIds(int $galleryId, string $ownerUid, int $limit = 20): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('m.file_id', 'c.rating', 'c.pick_state')
			->from($this->tableName, 'm')
			->innerJoin('m', 'proofing_media_cull', 'c', $qb->expr()->andX(
				$qb->expr()->eq('c.file_id', 'm.file_id'),
				$qb->expr()->eq('c.owner_uid', $qb->createNamedParameter($ownerUid)),
			))
			->where($qb->expr()->eq('m.gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->like('m.mime_type', $qb->createNamedParameter('image/%')))
			->andWhere($qb->expr()->neq('c.pick_state', $qb->createNamedParameter('reject')))
			->andWhere($qb->expr()->orX(
				$qb->expr()->eq('c.pick_state', $qb->createNamedParameter('pick')),
				$qb->expr()->gte('c.rating', $qb->createNamedParameter(3, IQueryBuilder::PARAM_INT)),
			))
			->orderBy('c.rating', 'DESC')->addOrderBy('m.file_id', 'ASC')
			->setMaxResults(max(1, min(200, $limit)));
		$rows = QueryResult::rows($qb->executeQuery());
		usort($rows, static fn (array $a, array $b): int => [(string)$b['pick_state'] === 'pick', (int)$b['rating'], -(int)$a['file_id']] <=> [(string)$a['pick_state'] === 'pick', (int)$a['rating'], -(int)$b['file_id']]);
		return array_map(static fn (array $row): int => (int)$row['file_id'], $rows);
	}

	/** @return list<array{file_id: int, relative_path: string, mime_type: string}> */
	public function groupingRows(MediaIndexQuery $query, int $afterFileId = 0, int $limit = 1000): array {
		$qb = $this->filteredQuery($query);
		$qb->select('m.file_id', 'm.relative_path', 'm.mime_type')
			->andWhere($qb->expr()->gt('m.file_id', $qb->createNamedParameter($afterFileId, IQueryBuilder::PARAM_INT)))
			->orderBy('m.file_id', 'ASC')->setMaxResults(max(1, min(2000, $limit)));
		return array_map(static fn (array $row): array => [
			'file_id' => (int)$row['file_id'],
			'relative_path' => (string)$row['relative_path'],
			'mime_type' => (string)$row['mime_type'],
		], QueryResult::rows($qb->executeQuery()));
	}

	/** @return array<string, int> */
	public function mimeCounts(MediaIndexQuery $query): array {
		$qb = $this->filteredQuery($query);
		$qb->select('m.mime_type')->addSelect($qb->func()->count('m.id', 'media_count'))->groupBy('m.mime_type');
		$counts = [];
		$result = $qb->executeQuery();
		while (($row = QueryResult::row($result)) !== false) $counts[(string)$row['mime_type']] = (int)$row['media_count'];
		$result->closeCursor();
		return $counts;
	}

	private function filteredQuery(MediaIndexQuery $query): IQueryBuilder {
		$qb = $this->db->getQueryBuilder();
		$qb->from($this->tableName, 'm')
			->where($qb->expr()->eq('m.gallery_id', $qb->createNamedParameter($query->galleryId, IQueryBuilder::PARAM_INT)));
		if ($query->minOwnerRating > 0 || $query->excludeRejected || $query->culling->active()) {
			$qb->leftJoin('m', 'proofing_media_cull', 'c', $qb->expr()->andX(
				$qb->expr()->eq('c.file_id', 'm.file_id'),
				$qb->expr()->eq('c.owner_uid', $qb->createNamedParameter($query->ownerUid)),
			));
			if ($query->minOwnerRating > 0) $qb->andWhere($qb->expr()->gte('c.rating', $qb->createNamedParameter($query->minOwnerRating, IQueryBuilder::PARAM_INT)));
			if ($query->excludeRejected) $qb->andWhere($qb->expr()->orX(
				$qb->expr()->isNull('c.pick_state'),
				$qb->expr()->neq('c.pick_state', $qb->createNamedParameter('reject')),
			));
			foreach (['rating' => 0, 'pick' => 'none', 'color' => 'none'] as $field => $default) {
				$value = $query->culling->$field;
				if ($value === null) continue;
				$column = match ($field) { 'pick' => 'pick_state', 'color' => 'color', default => 'rating' };
				$equals = $qb->expr()->eq('c.' . $column, $qb->createNamedParameter($value, is_int($value) ? IQueryBuilder::PARAM_INT : IQueryBuilder::PARAM_STR));
				$qb->andWhere($value === $default ? $qb->expr()->orX($equals, $qb->expr()->isNull('c.' . $column)) : $equals);
			}
		}
		if ($query->culling->client !== null) $qb->andWhere($this->clientFeedbackCondition($qb, $query->galleryId, $query->culling->client));
		if ($query->culling->fileIds !== null) $qb->andWhere($query->culling->fileIds === [] ? $qb->expr()->eq('m.file_id', $qb->createNamedParameter(-1, IQueryBuilder::PARAM_INT)) : $qb->expr()->in('m.file_id', $qb->createNamedParameter($query->culling->fileIds, IQueryBuilder::PARAM_INT_ARRAY)));
		if ($query->pathPrefix !== '') {
			$escaped = $this->db->escapeLikeParameter($query->pathPrefix);
			$qb->andWhere($qb->expr()->like('m.relative_path', $qb->createNamedParameter($escaped . '/%')));
		}
		if ($query->search !== '') {
			$escaped = $this->db->escapeLikeParameter($query->search);
			$qb->andWhere($qb->expr()->like('m.sort_key', $qb->createNamedParameter('%' . $escaped . '%')));
		}
		return $qb;
	}

	public function countGallery(int $galleryId): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count())->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)));
		return (int)QueryResult::value($qb->executeQuery());
	}

	/**
	 * @param list<int> $fileIds
	 * @return list<int>
	 */
	public function indexedFileIds(int $galleryId, string $generation, array $fileIds): array {
		if ($fileIds === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('file_id')->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('scan_generation', $qb->createNamedParameter($generation)))
			->andWhere($qb->expr()->in('file_id', $qb->createNamedParameter($fileIds, IQueryBuilder::PARAM_INT_ARRAY)));
		return array_map('intval', QueryResult::column($qb->executeQuery()));
	}

	/**
	 * @param list<int> $fileIds
	 * @return array<int, string> file names by file id, for indexed files only
	 */
	public function names(int $galleryId, array $fileIds): array {
		if ($fileIds === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('file_id', 'name')->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('file_id', $qb->createNamedParameter($fileIds, IQueryBuilder::PARAM_INT_ARRAY)));
		$names = [];
		foreach (QueryResult::rows($qb->executeQuery()) as $row) $names[(int)$row['file_id']] = (string)$row['name'];
		return $names;
	}

	public function lastSeenAt(int $galleryId): ?int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->max('seen_at'))->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)));
		$value = QueryResult::value($qb->executeQuery());
		return $value === false || $value === null ? null : (int)$value;
	}

	/** @return list<int> */
	public function fileIds(int $galleryId, int $limit, int $offset = 0): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('file_id')->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->orderBy('sort_key', 'ASC')->addOrderBy('file_id', 'ASC')
			->setFirstResult(max(0, $offset))->setMaxResults(max(1, $limit));
		return array_map('intval', QueryResult::column($qb->executeQuery()));
	}

	public function deleteOtherGenerations(int $galleryId, string $generation): int {
		$qb = $this->db->getQueryBuilder();
		$qb->delete($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->neq('scan_generation', $qb->createNamedParameter($generation)));
		return $qb->executeStatement();
	}

	public function deleteGallery(int $galleryId): int {
		$qb = $this->db->getQueryBuilder();
		$qb->delete($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)));
		return $qb->executeStatement();
	}

	/** @param array{name: string, mimeType: string, size: int, mtime: int, etag: string, capturedAt?: ?int, captureState?: string} $file */
	public function upsert(
		int $galleryId,
		int $fileId,
		int $parentId,
		string $relativePath,
		int $depth,
		string $generation,
		int $now,
		array $file,
	): void {
		$sortKey = mb_strtolower(mb_substr($relativePath, 0, 512));
		$naturalName = MediaSort::nameKey($file['name']);
		$capturedAt = $file['capturedAt'] ?? null;
		$qb = $this->db->getQueryBuilder();
		$updated = $qb->update($this->tableName)
			->set('parent_file_id', $qb->createNamedParameter($parentId, IQueryBuilder::PARAM_INT))
			->set('relative_path', $qb->createNamedParameter($relativePath))
			->set('sort_key', $qb->createNamedParameter($sortKey))
			->set('natural_name', $qb->createNamedParameter($naturalName, IQueryBuilder::PARAM_LOB))
			->set('captured_at', $qb->createNamedParameter($capturedAt, $capturedAt === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT))
			->set('capture_missing', $qb->createNamedParameter((int)($capturedAt === null), IQueryBuilder::PARAM_INT))
			->set('capture_state', $qb->createNamedParameter($file['captureState'] ?? 'pending'))
			->set('name', $qb->createNamedParameter($file['name']))
			->set('mime_type', $qb->createNamedParameter($file['mimeType']))
			->set('size', $qb->createNamedParameter($file['size'], IQueryBuilder::PARAM_INT))
			->set('mtime', $qb->createNamedParameter($file['mtime'], IQueryBuilder::PARAM_INT))
			->set('etag', $qb->createNamedParameter($file['etag']))
			->set('depth', $qb->createNamedParameter($depth, IQueryBuilder::PARAM_INT))
			->set('scan_generation', $qb->createNamedParameter($generation))
			->set('seen_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)))
			->executeStatement();
		if ($updated === 1) return;
		$qb = $this->db->getQueryBuilder();
		try {
			$qb->insert($this->tableName)->values([
				'gallery_id' => $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT),
				'file_id' => $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT),
				'parent_file_id' => $qb->createNamedParameter($parentId, IQueryBuilder::PARAM_INT),
				'relative_path' => $qb->createNamedParameter($relativePath),
				'sort_key' => $qb->createNamedParameter($sortKey),
				'natural_name' => $qb->createNamedParameter($naturalName, IQueryBuilder::PARAM_LOB),
				'captured_at' => $qb->createNamedParameter($capturedAt, $capturedAt === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT),
				'capture_missing' => $qb->createNamedParameter((int)($capturedAt === null), IQueryBuilder::PARAM_INT),
				'capture_state' => $qb->createNamedParameter($file['captureState'] ?? 'pending'),
				'name' => $qb->createNamedParameter($file['name']),
				'mime_type' => $qb->createNamedParameter($file['mimeType']),
				'size' => $qb->createNamedParameter($file['size'], IQueryBuilder::PARAM_INT),
				'mtime' => $qb->createNamedParameter($file['mtime'], IQueryBuilder::PARAM_INT),
				'etag' => $qb->createNamedParameter($file['etag']),
				'depth' => $qb->createNamedParameter($depth, IQueryBuilder::PARAM_INT),
				'scan_generation' => $qb->createNamedParameter($generation),
				'seen_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
			])->executeStatement();
		} catch (UniqueConstraintViolationException) {
			$this->upsert($galleryId, $fileId, $parentId, $relativePath, $depth, $generation, $now, $file);
		}
	}

	/** Restricts the index to files with client feedback in this gallery; subqueries keep paging and counts exact. */
	private function clientFeedbackCondition(IQueryBuilder $qb, int $galleryId, string $client): string|ICompositeExpression {
		$gallery = $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT);
		$subquery = function (string $table, string $alias, callable $where) use ($qb): string {
			$sub = $this->db->getQueryBuilder();
			$sub->select($alias . '.file_id')->from($table, $alias);
			$where($sub);
			return $qb->expr()->in('m.file_id', $qb->createFunction($sub->getSQL()));
		};
		if ($client === 'commented') {
			return $subquery('proofing_comments', 'cc', static function (IQueryBuilder $sub) use ($gallery): void {
				$sub->where($sub->expr()->eq('cc.gallery_id', $gallery))->andWhere($sub->expr()->isNull('cc.deleted_at'));
			});
		}
		$liked = $subquery('proofing_feedback', 'cf', static function (IQueryBuilder $sub) use ($qb, $gallery): void {
			$sub->where($sub->expr()->eq('cf.gallery_id', $gallery))->andWhere($sub->expr()->eq('cf.kind', $qb->createNamedParameter('like')));
		});
		$selected = $this->db->getQueryBuilder();
		$selected->select('ci.file_id')->from('proofing_selection_items', 'ci')
			->innerJoin('ci', 'proofing_selections', 'cs', $selected->expr()->eq('cs.id', 'ci.selection_id'))
			->where($selected->expr()->eq('cs.gallery_id', $gallery));
		return $qb->expr()->orX($liked, $qb->expr()->in('m.file_id', $qb->createFunction($selected->getSQL())));
	}
}
