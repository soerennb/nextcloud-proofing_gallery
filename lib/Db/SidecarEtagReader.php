<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/**
 * Looks up the XMP sidecars of a page of photos with one filecache query per storage, instead of
 * resolving each photo's parent folder and asking it whether the sidecar exists.
 */
class SidecarEtagReader {
	private const CHUNK = 500;

	public function __construct(private IDBConnection $db) {
	}

	/**
	 * @param list<int> $parentIds
	 * @param list<string> $names
	 * @return array<string, string> etag by "parentId/name" for each sidecar that exists
	 */
	public function etags(int $storageId, array $parentIds, array $names): array {
		$parentIds = array_values(array_unique($parentIds));
		$names = array_values(array_unique($names));
		if ($parentIds === [] || $names === []) return [];
		$etags = [];
		foreach (array_chunk($names, self::CHUNK) as $chunk) {
			$qb = $this->db->getQueryBuilder();
			$qb->select('parent', 'name', 'etag')->from('filecache')
				->where($qb->expr()->eq('storage', $qb->createNamedParameter($storageId, IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->in('parent', $qb->createNamedParameter($parentIds, IQueryBuilder::PARAM_INT_ARRAY)))
				->andWhere($qb->expr()->in('name', $qb->createNamedParameter($chunk, IQueryBuilder::PARAM_STR_ARRAY)));
			if (method_exists($qb, 'hintShardKey')) $qb->hintShardKey('storage', $storageId);
			$result = $qb->executeQuery();
			try {
				while (($row = $result->fetch()) !== false) {
					$etags[(int)$row['parent'] . '/' . (string)$row['name']] = (string)$row['etag'];
				}
			} finally {
				$result->closeCursor();
			}
		}
		return $etags;
	}
}
