<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\MultipleObjectsReturnedException;
use OCP\AppFramework\Db\QBMapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

/** @extends QBMapper<PublicLink> */
final class PublicLinkMapper extends QBMapper {
	public function __construct(IDBConnection $db) {
		parent::__construct($db, 'proofing_public_links', PublicLink::class);
	}

	/** @param list<int> $ids
	 * @return list<PublicLink> */
	public function findForGalleryIds(int $galleryId, array $ids): array {
		if ($ids === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('id', $qb->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)));
		return $this->findEntities($qb);
	}

	/**
	 * @param list<int> $galleryIds
	 * @return array<int, int> gallery id => core share id of the active primary link
	 */
	public function primaryShareIds(array $galleryIds): array {
		if ($galleryIds === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('gallery_id', 'core_share_id')->from($this->tableName)
			->where($qb->expr()->in('gallery_id', $qb->createNamedParameter($galleryIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->eq('is_primary', $qb->createNamedParameter(true, IQueryBuilder::PARAM_BOOL)))
			->andWhere($qb->expr()->eq('status', $qb->createNamedParameter('active')))
			->andWhere($qb->expr()->isNotNull('core_share_id'));
		$shares = [];
		foreach (QueryResult::rows($qb->executeQuery()) as $row) {
			$shares[(int)$row['gallery_id']] = (int)$row['core_share_id'];
		}
		return $shares;
	}

	/** @param list<int> $shareIds
	 * @return array<int, string> */
	public function shareExpirations(array $shareIds): array {
		if ($shareIds === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('id', 'expiration')->from('share')
			->where($qb->expr()->in('id', $qb->createNamedParameter($shareIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->isNotNull('expiration'));
		$expirations = [];
		foreach (QueryResult::rows($qb->executeQuery()) as $row) {
			$expirations[(int)$row['id']] = (string)$row['expiration'];
		}
		return $expirations;
	}

	/**
	 * Nextcloud deletes an expired link share when someone opens it, and owners
	 * can delete shares in Files, so a stored share ID may no longer exist.
	 *
	 * @param list<int> $shareIds
	 * @return array<int, true>
	 */
	public function existingShares(array $shareIds): array {
		if ($shareIds === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('share')
			->where($qb->expr()->in('id', $qb->createNamedParameter($shareIds, IQueryBuilder::PARAM_INT_ARRAY)));
		$existing = [];
		foreach (QueryResult::rows($qb->executeQuery()) as $row) $existing[(int)$row['id']] = true;
		return $existing;
	}

	/**
	 * @param list<int> $shareIds
	 * @return array<int, true>
	 */
	public function passwordProtectedShares(array $shareIds): array {
		if ($shareIds === []) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('id')->from('share')
			->where($qb->expr()->in('id', $qb->createNamedParameter($shareIds, IQueryBuilder::PARAM_INT_ARRAY)))
			->andWhere($qb->expr()->isNotNull('password'))
			->andWhere($qb->expr()->neq('password', $qb->createNamedParameter('')));
		$protected = [];
		foreach (QueryResult::rows($qb->executeQuery()) as $row) {
			$protected[(int)$row['id']] = true;
		}
		return $protected;
	}

	/** @throws DoesNotExistException|MultipleObjectsReturnedException */
	public function find(int $id): PublicLink {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->tableName)
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)));
		return $this->findEntity($qb);
	}

	/** @throws DoesNotExistException|MultipleObjectsReturnedException */
	public function findByToken(string $token): PublicLink {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->tableName)
			->where($qb->expr()->eq('token', $qb->createNamedParameter($token)));
		return $this->findEntity($qb);
	}

	/** @throws DoesNotExistException|MultipleObjectsReturnedException */
	public function findPrimary(int $galleryId): PublicLink {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('is_primary', $qb->createNamedParameter(true, IQueryBuilder::PARAM_BOOL)));
		return $this->findEntity($qb);
	}

	/** @return list<PublicLink> */
	public function findForGallery(int $galleryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->orderBy('is_primary', 'DESC')->addOrderBy('created_at', 'ASC');
		return $this->findEntities($qb);
	}

	/** @return list<PublicLink> */
	public function findUsableForGallery(int $galleryId): array {
		$qb = $this->db->getQueryBuilder();
		$qb->select('*')->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('status', $qb->createNamedParameter(['active', 'suspended'], IQueryBuilder::PARAM_STR_ARRAY)))
			->orderBy('is_primary', 'DESC')->addOrderBy('created_at', 'ASC');
		return $this->findEntities($qb);
	}

	public function countUsableForGallery(int $galleryId): int {
		$qb = $this->db->getQueryBuilder();
		$qb->select($qb->func()->count())->from($this->tableName)
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('status', $qb->createNamedParameter(['active', 'suspended'], IQueryBuilder::PARAM_STR_ARRAY)));
		return (int)QueryResult::value($qb->executeQuery());
	}

	public function clearPrimary(int $galleryId): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update($this->tableName)
			->set('is_primary', $qb->createNamedParameter(false, IQueryBuilder::PARAM_BOOL))
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}
}
