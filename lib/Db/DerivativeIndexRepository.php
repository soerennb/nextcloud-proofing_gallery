<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

use OCP\DB\Exception as DbException;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

final class DerivativeIndexRepository implements DerivativeIndex {
	private const TABLE = 'proofing_derivatives';

	public function __construct(private IDBConnection $db) {
	}

	public function record(string $kind, string $key, string $path, int $size, int $now, ?int $fileId = null): void {
		$qb = $this->db->getQueryBuilder();
		try {
			$qb->insert(self::TABLE)->values([
				'kind' => $qb->createNamedParameter($kind),
				'cache_key' => $qb->createNamedParameter($key),
				'path' => $qb->createNamedParameter($path),
				'size' => $qb->createNamedParameter($size, IQueryBuilder::PARAM_INT),
				'created_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				'used_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				'file_id' => $qb->createNamedParameter($fileId, $fileId === null ? IQueryBuilder::PARAM_NULL : IQueryBuilder::PARAM_INT),
			])->executeStatement();
		} catch (DbException $exception) {
			// A concurrent request recorded the same content-addressed derivative.
			if ($exception->getReason() !== DbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) throw $exception;
		}
	}

	public function touch(string $kind, string $key, int $now, int $staleBefore): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update(self::TABLE)
			->set('used_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('kind', $qb->createNamedParameter($kind)))
			->andWhere($qb->expr()->eq('cache_key', $qb->createNamedParameter($key)))
			->andWhere($qb->expr()->lt('used_at', $qb->createNamedParameter($staleBefore, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	public function unusedSince(int $before, int $limit): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'kind', 'path')->from(self::TABLE)
			->where($qb->expr()->lt('used_at', $qb->createNamedParameter($before, IQueryBuilder::PARAM_INT)))
			->orderBy('used_at', 'ASC')->addOrderBy('id', 'ASC')
			->setMaxResults(max(1, $limit));
		return array_map(static fn (array $row): array => [
			'id' => (int)$row['id'], 'kind' => (string)$row['kind'], 'path' => (string)$row['path'],
		], QueryResult::rows($qb->executeQuery()));
	}

	public function forFiles(array $fileIds, int $limit): array {
		$fileIds = array_values(array_unique(array_map('intval', $fileIds)));
		if ($fileIds === []) return [];
		$rows = [];
		foreach (array_chunk($fileIds, 500) as $chunk) {
			$qb = $this->db->getQueryBuilder();
			$qb->select('id', 'kind', 'path')->from(self::TABLE)
				->where($qb->expr()->in('file_id', $qb->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
				->orderBy('id', 'ASC')->setMaxResults(max(1, $limit - count($rows)));
			foreach (QueryResult::rows($qb->executeQuery()) as $row) {
				$rows[] = ['id' => (int)$row['id'], 'kind' => (string)$row['kind'], 'path' => (string)$row['path']];
			}
			if (count($rows) >= $limit) break;
		}
		return $rows;
	}

	public function delete(array $ids): int {
		if ($ids === []) return 0;
		$deleted = 0;
		foreach (array_chunk($ids, 500) as $chunk) {
			$qb = $this->db->getQueryBuilder();
			$qb->delete(self::TABLE)->where($qb->expr()->in('id', $qb->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)));
			$deleted += $qb->executeStatement();
		}
		return $deleted;
	}

	public function totalBytes(): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->sum('size'))->from(self::TABLE);
		return (int)$qb->executeQuery()->fetchOne();
	}
}
