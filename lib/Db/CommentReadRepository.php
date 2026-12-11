<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

use Doctrine\DBAL\Exception\UniqueConstraintViolationException;
use OCA\ProofingGallery\Domain\CollaborationActor;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\Exception as OcpDbException;
use OCP\IDBConnection;

/** Receipts acknowledge exact visible comments, never a timestamp or a hidden thread. */
class CommentReadRepository {
	public function __construct(private IDBConnection $db) {
	}

	public static function viewerKey(CollaborationActor $actor): string {
		return hash('sha256', $actor->isGuest() ? 'guest:' . $actor->guestId() : 'user:' . $actor->userUid());
	}

	/** @return list<array<string, mixed>> */
	public function comments(int $galleryId, ?CollaborationActor $viewer, bool $private, ?int $fileId = null): array {
		if ($private && $viewer === null) return [];
		$qb = $this->db->getQueryBuilder();
		$qb->select('c.id', 'c.file_id', 'c.actor_uid', 'c.guest_id')->selectAlias('r.id', 'read_id')->selectAlias('root.resolved_at', 'resolved_at')
			->from('proofing_comments', 'c')
			->leftJoin('c', 'proofing_comments', 'root', $qb->expr()->eq('root.id', $qb->createFunction('COALESCE(c.parent_id, c.id)')))
			->leftJoin('c', 'proofing_comment_reads', 'r', $qb->expr()->andX(
				$qb->expr()->eq('r.comment_id', 'c.id'),
				$qb->expr()->eq('r.viewer_key', $qb->createNamedParameter($viewer === null ? '' : self::viewerKey($viewer))),
			))
			->where($qb->expr()->eq('c.gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('c.deleted_at'));
		if ($fileId !== null) $qb->andWhere($qb->expr()->eq('c.file_id', $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT)));
		if ($private && $viewer !== null) {
			$qb->andWhere($viewer->isGuest()
				? $qb->expr()->eq('c.guest_id', $qb->createNamedParameter($viewer->guestId(), IQueryBuilder::PARAM_INT))
				: $qb->expr()->eq('c.actor_uid', $qb->createNamedParameter($viewer->userUid())));
		}
		return QueryResult::rows($qb->executeQuery());
	}

	/** @param list<int> $commentIds */
	public function acknowledge(int $galleryId, int $fileId, CollaborationActor $viewer, array $commentIds): void {
		foreach ($commentIds as $commentId) {
			$qb = $this->db->getQueryBuilder();
			try {
				$qb->insert('proofing_comment_reads')->values([
					'gallery_id' => $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT),
					'file_id' => $qb->createNamedParameter($fileId, IQueryBuilder::PARAM_INT),
					'comment_id' => $qb->createNamedParameter($commentId, IQueryBuilder::PARAM_INT),
					'viewer_key' => $qb->createNamedParameter(self::viewerKey($viewer)),
					'actor_uid' => $qb->createNamedParameter($viewer->userUid()),
					'guest_id' => $qb->createNamedParameter($viewer->guestId(), IQueryBuilder::PARAM_INT),
				])->executeStatement();
			} catch (UniqueConstraintViolationException) {
				// Two tabs can acknowledge the same comment concurrently.
			} catch (OcpDbException $exception) {
				if ($exception->getReason() !== OcpDbException::REASON_UNIQUE_CONSTRAINT_VIOLATION) throw $exception;
			}
		}
	}
}
