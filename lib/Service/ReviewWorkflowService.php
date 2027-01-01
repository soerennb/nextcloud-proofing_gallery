<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Domain\ReviewRound;
use OCA\ProofingGallery\Db\CollaborationRepository;
use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Db\PublicLinkMapper;
use OCA\ProofingGallery\Db\ReviewRoundRepository;
use OCA\ProofingGallery\Dto\GallerySettings;
use OCA\ProofingGallery\Exception\ReviewConflictException;
use OCA\ProofingGallery\Exception\RuleViolationException;
use OCA\ProofingGallery\Domain\CollaborationActor;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Db\TTransactional;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IDBConnection;

final class ReviewWorkflowService {
	use TTransactional;

	private const PROGRESS_PREVIEW_LIMIT = 6;

	public function __construct(
		private ReviewRoundRepository $rounds,
		private PublicLinkMapper $links,
		private GalleryAccessService $access,
		private CollaborationRepository $collaboration,
		private ActivityService $activity,
		private IntegrationEventService $integrations,
		private ITimeFactory $clock,
		private IDBConnection $db,
	) {
	}

	/** @return array<string, mixed> */
	public function publicState(Gallery $gallery, PublicLink $link, ?CollaborationActor $actor = null): array {
		$rules = $this->rules($gallery, $link);
		$selection = $actor === null ? null : $this->collaboration->latestSelectionForLink((int)$gallery->getId(), (int)$link->getId(), $actor->guestId(), $actor->userUid());
		$round = $link->getReviewEnabled() && $link->getStatus() !== PublicLink::STATUS_INACTIVE ? $this->ensure($gallery, $link) : null;
		// Only the visitor's own open selection travels back, so a draft or returned choice can be continued.
		$open = $link->getReviewEnabled() && $selection !== null && $selection['status'] === 'open';
		return [
			'enabled' => $link->getReviewEnabled(),
			'dueDate' => $rules['dueDate'],
			'rules' => ['minimum' => $rules['minimum'], 'maximum' => $rules['maximum']],
			'progress' => $selection === null ? null : ['count' => (int)$selection['item_count'], 'status' => (string)$selection['status']]
				+ ($open ? ['fileIds' => $this->collaboration->selectionFileIds((int)$selection['id']), 'message' => (string)$selection['message']] : []),
			'current' => $round === null ? null : $this->present($round) + ['mine' => $actor !== null && $actor->submitted($round)],
			'completed' => $gallery->getWorkflowState() === 'completed',
		];
	}

	/** @return array{items: list<array<string, mixed>>} */
	public function overview(string $userUid, int $galleryId): array {
		$gallery = $this->access->view($userUid, $galleryId);
		$items = [];
		$links = $this->links->findForGallery($galleryId);
		$shareIds = array_values(array_filter(array_map(static fn (PublicLink $link): ?int => $link->getCoreShareId(), $links), static fn (?int $id): bool => $id !== null));
		$expirations = $this->links->shareExpirations($shareIds);
		foreach ($links as $link) {
			// Inactive links have no client yet, so they have no review round either.
			if ($link->getStatus() === PublicLink::STATUS_INACTIVE) continue;
			$current = $link->getReviewEnabled() ? $this->ensure($gallery, $link) : null;
			$rules = $this->rules($gallery, $link);
			$expiration = $expirations[$link->getCoreShareId()] ?? null;
			$timestamp = $expiration === null ? false : strtotime($expiration);
			$items[] = [
				'linkId' => (int)$link->getId(), 'name' => $link->getName(), 'linkStatus' => $link->getStatus(),
				'expiresAt' => $expiration === null ? null : substr($expiration, 0, 10),
				'expired' => $timestamp !== false && $timestamp <= $this->clock->getTime(),
				'enabled' => $link->getReviewEnabled(), 'dueDate' => $rules['dueDate'],
				'rules' => $rules,
				'current' => $current === null ? null : $this->present($current, true),
				'progress' => $current === null ? null : $this->ownerProgress($gallery, $link, $current),
				'history' => $current === null ? [] : array_map(fn (array $row): array => $this->present($row, true), $this->rounds->history((int)$link->getId())),
			];
		}
		return ['items' => $items, 'canEdit' => $this->access->permissions($userUid, $gallery)['canEdit']];
	}

	public function synchronize(Gallery $gallery, PublicLink $link): void {
		if (!$link->getReviewEnabled()) return;
		$current = $this->ensure($gallery, $link);
		$dueDate = $this->rules($gallery, $link)['dueDate'];
		if (($current['due_date'] ?? null) !== $dueDate) {
			$this->rounds->updateDueDates([(int)$current['id']], $dueDate, $this->clock->getTime());
		}
	}

	/** @return array<string, mixed> */
	public function submit(Gallery $gallery, PublicLink $link, CollaborationActor $actor): array {
		$this->assertLink($gallery, $link);
		if (!$link->getReviewEnabled()) throw new \InvalidArgumentException('Review submission is disabled for this link');
		$current = $this->ensure($gallery, $link);
		$rules = $this->rules($gallery, $link);
		$now = $this->clock->getTime();
		$selection = $this->collaboration->latestSelectionForLink((int)$gallery->getId(), (int)$link->getId(), $actor->guestId(), $actor->userUid());
		if ($selection === null || $selection['status'] !== 'open') throw new RuleViolationException('selection_missing', 'Save a selection draft before submitting');
		$count = (int)$selection['item_count'];
		if ($count < $rules['minimum']) throw new RuleViolationException('selection_minimum', 'Select at least ' . $rules['minimum'] . ' photos before submitting', $rules['minimum']);
		if ($rules['maximum'] > 0 && $count > $rules['maximum']) throw new RuleViolationException('selection_maximum', 'Select no more than ' . $rules['maximum'] . ' photos before submitting', $rules['maximum']);
		$this->atomic(function () use ($gallery, $selection, $link, $current, $actor, $now, $rules): void {
			if (!$this->collaboration->submitSelection((int)$selection['id'], (int)$link->getId(), $now)
				|| !$this->rounds->submit((int)$current['id'], (int)$selection['id'], $actor->guestId(), $actor->userUid(), $now, $rules['dueDate'])) {
				throw new ReviewConflictException('This review round is no longer open');
			}
			$this->collaboration->markResponseReceived((int)$gallery->getId(), $now);
			$this->activity->recordActor($gallery, $actor, 'review.submitted', ['publicLinkId' => (int)$link->getId(), 'round' => (int)$current['round_number']]);
			$this->integrations->emit('review.submitted', (int)$gallery->getId(), ['publicLinkId' => (int)$link->getId(), 'round' => (int)$current['round_number']]);
		}, $this->db);

		return $this->publicState($gallery, $link, $actor);
	}

	/** @return array<string, mixed> */
	public function transition(string $userUid, int $galleryId, int $linkId, string $action, ?string $expectedSelection = null): array {
		$gallery = $this->access->edit($userUid, $galleryId);
		$link = $this->owned($gallery, $linkId);
		if (!$link->getReviewEnabled()) throw new \InvalidArgumentException('Review workflow is disabled for this link');
		$current = $this->ensure($gallery, $link);
		$now = $this->clock->getTime();
		try {
			$this->atomic(function () use ($action, $current, $gallery, $now, $linkId, $galleryId, $expectedSelection): void {
				[$roundFrom, $roundTo, $type] = match ($action) {
					'approve' => ['submitted', 'approved', 'review.approved'],
					'request-changes' => ['submitted', 'changes_requested', 'review.changes_requested'],
					'reopen' => ['approved', 'awaiting_feedback', 'review.reopened'],
					default => throw new \InvalidArgumentException('Unknown review action'),
				};
				$selectionId = (int)$current['selection_id'];
				if (!$selectionId || !$this->rounds->decide((int)$current['id'], $selectionId, $roundFrom, $roundTo, $now)
					|| !$this->collaboration->transitionSelection($selectionId, self::selectionStatus($roundFrom), self::selectionStatus($roundTo), $now, $expectedSelection)) {
					throw new ReviewConflictException('The submitted selection is missing or has changed');
				}
				$this->activity->record($gallery, null, $type, ['publicLinkId' => $linkId, 'round' => (int)$current['round_number']]);
				$this->integrations->emit($type, $galleryId, ['publicLinkId' => $linkId, 'round' => (int)$current['round_number']]);
			}, $this->db);
		} catch (ReviewConflictException|\InvalidArgumentException $exception) {
			throw $exception;
		} catch (\Throwable) {
			throw new ReviewConflictException('The review state changed in another session');
		}

		return $this->overview($userUid, $galleryId);
	}

	/** @return array<string, mixed> */
	private function ensure(Gallery $gallery, PublicLink $link): array {
		$current = $this->rounds->current((int)$link->getId());
		if ($current !== null) return $current;
		try {
			$this->rounds->create($link->getGalleryId(), (int)$link->getId(), 1, $this->rules($gallery, $link)['dueDate'], $this->clock->getTime());
		} catch (\Throwable) {
			// A concurrent request may have created the first round.
		}
		return $this->rounds->current((int)$link->getId()) ?? throw new \RuntimeException('Review round could not be created');
	}

	private function owned(Gallery $gallery, int $linkId): PublicLink {
		try { $link = $this->links->find($linkId); } catch (DoesNotExistException) { throw new \InvalidArgumentException('Public link not found'); }
		$this->assertLink($gallery, $link);
		return $link;
	}

	private function assertLink(Gallery $gallery, PublicLink $link): void {
		if ($link->getGalleryId() !== $gallery->getId() || $link->getStatus() !== 'active') throw new \InvalidArgumentException('Public link not found');
	}

	/** @return array{minimum: int, maximum: int, dueDate: ?string} */
	private function rules(Gallery $gallery, PublicLink $link): array {
		$defaults = GallerySettings::fromArray(json_decode($gallery->getSettings(), true, flags: JSON_THROW_ON_ERROR))->review;
		return [
			'minimum' => $link->getReviewSelectionMin() ?? $defaults->selectionMinimum,
			'maximum' => $link->getReviewSelectionMax() ?? $defaults->selectionMaximum,
			'dueDate' => $link->getReviewDueDate() ?? $defaults->selectionDueDate,
		];
	}

	private static function selectionStatus(string $roundStatus): string {
		return match ($roundStatus) {
			'approved' => 'completed',
			'submitted' => 'submitted',
			'changes_requested', 'awaiting_feedback' => 'open',
			default => throw new \UnexpectedValueException('Unknown review round status'),
		};
	}

	/** Only an undecided round without a submission can preview the latest draft.
	 * @param array<string, mixed> $round
	 * @return array{selectionId: string, count: int, status: string, fileIds: list<int>}|null
	 */
	private function ownerProgress(Gallery $gallery, PublicLink $link, array $round): ?array {
		$draft = in_array($round['status'], ReviewRound::OPEN, true);
		if (!$draft && $round['selection_id'] === null) return null;
		$selection = $this->collaboration->reviewProgress((int)$gallery->getId(), (int)$link->getId(), $draft ? null : (int)$round['selection_id']);
		if ($selection === null) return null;
		if ($selection['status'] !== self::selectionStatus($round['status'])) return null;
		return [
			'selectionId' => (string)$selection['public_id'],
			'count' => (int)$selection['item_count'], 'status' => (string)$selection['status'],
			'fileIds' => array_slice($this->collaboration->selectionFileIds((int)$selection['id']), 0, self::PROGRESS_PREVIEW_LIMIT),
		];
	}

	/** @param array<string, mixed> $row
	 * @return array<string, mixed>
	 */
	private function present(array $row, bool $includeActor = false): array {
		$submittedAt = $row['submitted_at'] === null ? null : (int)$row['submitted_at'];
		$result = [
			'round' => (int)$row['round_number'], 'status' => (string)$row['status'],
			'dueDate' => $row['due_date'] === null ? null : (string)$row['due_date'],
			'submittedAt' => $submittedAt,
			'submittedLate' => ReviewRound::submittedLate($row['submitted_due_date'], $submittedAt),
			'decidedAt' => $row['decided_at'] === null ? null : (int)$row['decided_at'],
			'updatedAt' => (int)$row['updated_at'],
		];
		if ($includeActor) $result['submittedBy'] = $row['submitted_by'] === null ? null : (string)$row['submitted_by'];
		return $result;
	}
}
