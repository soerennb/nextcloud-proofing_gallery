<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

use OCA\ProofingGallery\Domain\ReviewRound;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\IUserManager;

final class ReviewRoundRepository {
	public function __construct(private IDBConnection $db, private IUserManager $users) {
	}

	/** @return array<string, mixed>|null */
	public function current(int $publicLinkId): ?array {
		$qb = $this->db->getQueryBuilder();
		$row = QueryResult::firstRow($qb->select('r.*', 'g.display_name AS submitted_by_guest')
			->from('proofing_review_rounds', 'r')
			->leftJoin('r', 'proofing_guests', 'g', $qb->expr()->eq('g.id', 'r.submitted_by_guest_id'))
			->where($qb->expr()->eq('r.public_link_id', $qb->createNamedParameter($publicLinkId, IQueryBuilder::PARAM_INT)))
			->orderBy('r.round_number', 'DESC')->setMaxResults(1)->executeQuery());
		return $row === false ? null : $this->withSubmitter($row);
	}

	/** @return list<array<string, mixed>> */
	public function history(int $publicLinkId): array {
		$qb = $this->db->getQueryBuilder();
		return array_map($this->withSubmitter(...), QueryResult::rows($qb->select('r.*', 'g.display_name AS submitted_by_guest')
			->from('proofing_review_rounds', 'r')
			->leftJoin('r', 'proofing_guests', 'g', $qb->expr()->eq('g.id', 'r.submitted_by_guest_id'))
			->where($qb->expr()->eq('r.public_link_id', $qb->createNamedParameter($publicLinkId, IQueryBuilder::PARAM_INT)))
			->orderBy('r.round_number', 'DESC')->executeQuery()));
	}

	public function create(int $galleryId, int $publicLinkId, int $number, ?string $dueDate, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->insert('proofing_review_rounds')->values([
			'gallery_id' => $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT),
			'public_link_id' => $qb->createNamedParameter($publicLinkId, IQueryBuilder::PARAM_INT),
			'round_number' => $qb->createNamedParameter($number, IQueryBuilder::PARAM_INT),
			'status' => $qb->createNamedParameter('awaiting_feedback'),
			'due_date' => $qb->createNamedParameter($dueDate),
			'submitted_by_guest_id' => $qb->createNamedParameter(null),
			'submitted_by_actor_uid' => $qb->createNamedParameter(null),
			'submitted_at' => $qb->createNamedParameter(null),
			'decided_at' => $qb->createNamedParameter(null),
			'created_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
			'updated_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
		])->executeStatement();
	}

	/** Called under the gallery lock. Only the latest round inherits future deadline changes. */
	public function synchronizeInheritedDates(int $galleryId, ?string $dueDate, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$expr = $qb->expr();
		$ids = QueryResult::column($qb->select('r.id')->from('proofing_review_rounds', 'r')
			->innerJoin('r', 'proofing_public_links', 'l', $expr->eq('l.id', 'r.public_link_id'))
			->leftJoin('r', 'proofing_review_rounds', 'newer', $expr->andX(
				$expr->eq('newer.public_link_id', 'r.public_link_id'),
				$expr->gt('newer.round_number', 'r.round_number'),
			))
			->where($expr->eq('r.gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($expr->isNull('newer.id'))
			->andWhere($expr->eq('l.review_enabled', $qb->createNamedParameter(true, IQueryBuilder::PARAM_BOOL)))
			->andWhere($expr->isNull('l.review_due_date'))
			->andWhere($dueDate === null ? $expr->isNotNull('r.due_date')
				: $expr->orX($expr->isNull('r.due_date'), $expr->neq('r.due_date', $qb->createNamedParameter($dueDate))))
			->executeQuery());

		foreach (array_chunk($ids, 500) as $batch) {
			$this->updateDueDates(array_map(intval(...), $batch), $dueDate, $now);
		}
	}

	/** @param list<int> $ids */
	public function updateDueDates(array $ids, ?string $dueDate, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_review_rounds')
			->set('due_date', $qb->createNamedParameter($dueDate))
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->in('id', $qb->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)))
			->executeStatement();
	}

	public function submit(int $id, int $selectionId, ?int $guestId, ?string $actorUid, int $now, ?string $dueDate): bool {
		if (($guestId === null) === ($actorUid === null)) throw new \InvalidArgumentException('Review actor must be either a guest or a user');
		$qb = $this->db->getQueryBuilder();
		return $qb->update('proofing_review_rounds')
			->set('status', $qb->createNamedParameter('submitted'))
			->set('selection_id', $qb->createNamedParameter($selectionId, IQueryBuilder::PARAM_INT))
			->set('submitted_by_guest_id', $qb->createNamedParameter($guestId, IQueryBuilder::PARAM_INT))
			->set('submitted_by_actor_uid', $qb->createNamedParameter($actorUid))
			->set('submitted_due_date', $qb->createNamedParameter($dueDate))
			->set('submitted_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('status', $qb->createNamedParameter(ReviewRound::OPEN, IQueryBuilder::PARAM_STR_ARRAY)))
			->executeStatement() === 1;
	}

	/** @param array<string, mixed> $row
	 * @return array<string, mixed>
	 */
	private function withSubmitter(array $row): array {
		$guestName = $row['submitted_by_guest'] ?? null;
		$uid = $row['submitted_by_actor_uid'] ?? null;
		$row['submitted_by'] = is_string($guestName) && $guestName !== ''
			? $guestName
			: (is_string($uid) && $uid !== '' ? $this->users->get($uid)?->getDisplayName() : null);
		unset($row['submitted_by_guest']);
		return $row;
	}

	public function decide(int $id, int $selectionId, string $from, string $to, int $now): bool {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_review_rounds')
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('selection_id', $qb->createNamedParameter($selectionId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('status', $qb->createNamedParameter($from)));
		$qb->set('status', $qb->createNamedParameter($to));
		if ($to === 'approved') {
			$qb->set('decided_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT));
		} else {
			foreach (['submitted_due_date', 'selection_id', 'submitted_by_guest_id', 'submitted_by_actor_uid', 'submitted_at', 'decided_at'] as $column) {
				$qb->set($column, $qb->createNamedParameter(null));
			}
		}
		return $qb->executeStatement() === 1;
	}

	/** @return array{open: int, submitted: int, approved: int, overdue: int} */
	public function health(string $today): array {
		$counts = ['open' => 0, 'submitted' => 0, 'approved' => 0, 'overdue' => 0];
		$qb = $this->db->getQueryBuilder();
		$rows = QueryResult::rows($qb->select('r.status', $qb->func()->count('*', 'count'))
			->from('proofing_review_rounds', 'r')
			->leftJoin('r', 'proofing_review_rounds', 'newer', $qb->expr()->andX(
				$qb->expr()->eq('newer.public_link_id', 'r.public_link_id'),
				$qb->expr()->gt('newer.round_number', 'r.round_number'),
			))
			->innerJoin('r', 'proofing_public_links', 'l', $qb->expr()->eq('l.id', 'r.public_link_id'))
			->where($qb->expr()->eq('l.status', $qb->createNamedParameter('active')))
			->andWhere($qb->expr()->eq('l.review_enabled', $qb->createNamedParameter(true, IQueryBuilder::PARAM_BOOL)))
			->andWhere($qb->expr()->isNull('newer.id'))
			->groupBy('r.status')->executeQuery());
		foreach ($rows as $row) {
			$status = (string)$row['status'];
			if (in_array($status, ReviewRound::OPEN, true)) $counts['open'] += (int)$row['count'];
			if ($status === 'submitted') $counts['submitted'] += (int)$row['count'];
			if ($status === 'approved') $counts['approved'] += (int)$row['count'];
		}
		$overdue = $this->db->getQueryBuilder();
		$overdue->select($overdue->func()->count())->from('proofing_review_rounds', 'r')
			->leftJoin('r', 'proofing_review_rounds', 'newer', $overdue->expr()->andX(
				$overdue->expr()->eq('newer.public_link_id', 'r.public_link_id'),
				$overdue->expr()->gt('newer.round_number', 'r.round_number'),
			))
			->innerJoin('r', 'proofing_public_links', 'l', $overdue->expr()->eq('l.id', 'r.public_link_id'))
			->where($overdue->expr()->in('r.status', $overdue->createNamedParameter(ReviewRound::OPEN, IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($overdue->expr()->lt('r.due_date', $overdue->createNamedParameter($today)))
			->andWhere($overdue->expr()->isNull('newer.id'))
			->andWhere($overdue->expr()->eq('l.status', $overdue->createNamedParameter('active')));
		$counts['overdue'] = (int)QueryResult::value($overdue->executeQuery());
		return $counts;
	}
}
