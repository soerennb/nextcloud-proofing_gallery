<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use InvalidArgumentException;
use OCA\ProofingGallery\Db\CollaborationRepository;
use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Domain\SelectionExportFields;
use OCA\ProofingGallery\Dto\PublicShareContext;
use OCA\ProofingGallery\Exception\MediaNotFoundException;
use OCA\ProofingGallery\Exception\RuleViolationException;
use OCP\Files\File;
use OCA\ProofingGallery\Db\GuestRating;
use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Domain\CollaborationReadScope;
use OCA\ProofingGallery\Domain\CollaborationActor;
use OCA\ProofingGallery\Domain\FeedbackVisibility;
use OCA\ProofingGallery\Domain\GalleryMode;
use OCA\ProofingGallery\Dto\GallerySettings;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\IDBConnection;

final class CollaborationService {
	private const MAX_FEEDBACK_PER_GALLERY = 200000;
	private const MAX_COMMENTS_PER_GALLERY = 10000;
	private const MAX_COMMENTS_PER_GUEST = 1000;
	private const MAX_SELECTIONS_PER_GALLERY = 2000;
	private const MAX_SELECTIONS_PER_GUEST = 100;
	/** A repeated identical selection within this time is a retry after a lost answer, not a second choice. */
	private const SELECTION_RETRY_SECONDS = 600;
	/** @var list<array{gallery: Gallery, type: string, createdAt: int, recipients: list<string>, nativeStateIds: list<int>}> */
	private array $stagedActivities = [];
	public function __construct(
		private CollaborationRepository $repository,
		private IDBConnection $db,
		private ITimeFactory $clock,
		private FolderService $folders,
		private CollectionService $collections,
		private NotificationService $notifications,
		private CapabilityPolicyService $capabilities,
		private CullingService $culling,
		private GuestRatingService $guestRatings,
		private SelectionExport $exports,
		private PublicMediaResolver $publicMedia,
		private FeedbackPolicyService $feedback,
		private PinThreadService $threads,
	) {
	}

	/** @param list<int> $visibleFileIds
	 * @return array<string, mixed> */
	public function publicState(Gallery $gallery, ?CollaborationActor $actor, int $cursor, array $visibleFileIds = []): array {
		$settings = $this->settings($gallery);
		$scope = $settings->review->visibility === FeedbackVisibility::Collaborative
			? CollaborationReadScope::all()
			: ($actor === null ? CollaborationReadScope::none() : $this->actorScope($actor));
		return $this->state($gallery, $actor, $scope, $cursor, $visibleFileIds, false);
	}

	/** @param list<int> $visibleFileIds
	 * @return array<string, mixed> */
	public function ownerState(Gallery $gallery, array $visibleFileIds = [], ?CollaborationActor $actor = null): array {
		return $this->state($gallery, $actor, CollaborationReadScope::all(), 0, $visibleFileIds, $visibleFileIds === [], true);
	}

	/**
	 * Comments of one image for its owner, without the gallery's feedback, selections and events.
	 * The caller must have checked that the image belongs to the gallery.
	 *
	 * @return array{policy: array<string, mixed>, comments: list<array<string, mixed>>}
	 */
	public function ownerFileComments(Gallery $gallery, int $fileId, CollaborationActor $actor, int $afterCommentId): array {
		$comments = $this->repository->ownerFileComments((int)$gallery->getId(), $fileId, $afterCommentId);
		return [
			'policy' => $this->policy($this->settings($gallery), $actor),
			'comments' => $this->threads->decorate($gallery, $this->presentComments($comments, $actor), $actor, true),
		];
	}

	/** @return array<string, mixed> */
	private function policy(GallerySettings $settings, ?CollaborationActor $actor): array {
		return [
			'enabled' => $settings->mode === GalleryMode::Collaboration,
			'visibility' => $settings->review->visibility->value,
			'colorLabels' => $settings->review->colorLabels,
			'requiresSession' => $actor === null,
			'features' => [
				'likes' => $settings->review->likes && $this->capabilities->feature('likes'),
				'colors' => $settings->review->colors && $this->capabilities->feature('colors'),
				'comments' => $settings->review->comments && $this->capabilities->feature('comments'),
				'annotations' => $settings->review->annotations && $this->capabilities->feature('annotations'),
				'selections' => $settings->review->selections && $this->capabilities->feature('selections'),
			],
		];
	}

	/** @param list<int> $visibleFileIds
	 * @return array<string, mixed> */
	private function state(Gallery $gallery, ?CollaborationActor $actor, CollaborationReadScope $scope, int $cursor, array $visibleFileIds, bool $allFiles, bool $management = false): array {
		$settings = $this->settings($gallery);
		$visibleFileIds = array_values(array_unique(array_filter(array_map('intval', $visibleFileIds), static fn (int $id): bool => $id > 0)));
		if (count($visibleFileIds) > 200) throw new InvalidArgumentException('Too many visible media IDs');
		$state = $this->repository->state($gallery->getId(), $scope, $cursor, $visibleFileIds, $allFiles);
		if (($state['unchanged'] ?? false) === true) return ['unchanged' => true, 'cursor' => $cursor];
		$feedback = $state['feedback'];
		$comments = $state['comments'];
		$selections = $state['selections'];
		if ($gallery->getSourceType() === 'collection') {
			$available = array_fill_keys(array_column($this->collections->availableItems($gallery), 'id'), true);
			$feedback = array_values(array_filter($feedback, static fn (array $row): bool => isset($available[(int)$row['file_id']])));
			$comments = array_values(array_filter($comments, static fn (array $row): bool => isset($available[(int)$row['file_id']])));
			foreach ($selections as &$selection) {
				$selection['fileIds'] = array_values(array_filter(
					$selection['fileIds'],
					static fn (int $fileId): bool => isset($available[$fileId]),
				));
			}
			unset($selection);
		}
		$events = array_map(static fn (array $row): array => [
			'id' => (int)$row['id'],
			'type' => $row['event_type'],
			'payload' => json_decode($row['payload'], true, flags: JSON_THROW_ON_ERROR),
			'createdAt' => (int)$row['created_at'],
		], $state['events']);
		$nextCursor = $scope->isEmpty() ? 0 : $cursor;
		foreach ($events as $event) {
			$nextCursor = max($nextCursor, (int)$event['id']);
		}

		$likes = [];
		$colors = [];
		$colorStates = [];
		foreach ($feedback as $row) {
			$fileId = (int)$row['file_id'];
			if ($row['kind'] === 'like') {
				$likes[$fileId] ??= ['count' => 0, 'mine' => false];
				$likes[$fileId]['count']++;
				if ($actor !== null && $actor->owns($row)) {
					$likes[$fileId]['mine'] = true;
				}
			}
			if ($row['kind'] === 'color' && $actor !== null && $actor->owns($row)) {
				$colors[$fileId] = $row['value'];
			}
			if ($row['kind'] === 'color') {
				$colorStates[$fileId] ??= [];
				$colorStates[$fileId][$row['value']] = ($colorStates[$fileId][$row['value']] ?? 0) + 1;
			}
		}

		return [
			'policy' => $this->policy($settings, $actor),
			'guest' => $actor,
			'likes' => $likes,
			'colors' => $colors,
			'colorStates' => $colorStates,
			'comments' => $this->threads->decorate($gallery, $this->presentComments($comments, $actor), $actor, $management),
			'selections' => $this->presentSelections($selections, $actor),
			'events' => $events,
			'cursor' => $nextCursor,
			'delta' => (bool)($state['delta'] ?? false),
			'reset' => (bool)($state['reset'] ?? false),
		];
	}

	/** @return array{items:list<array<string,mixed>>,total:int,counts:array{open:int,completed:int,all:int},nextCursor:?string} */
	public function ownerSelectionPage(Gallery $gallery, int $limit, ?string $cursor, ScopedCursorCodec $cursors, ?int $linkId = null, string $filter = 'all'): array {
		$limit = max(1, min(100, $limit));
		$galleryId = (int)$gallery->getId();
		// Read submitted and ordinary drafts as separate ID ranges, independent of DB collation.
		$groups = match ($filter) {
			'open' => ['submitted', 'open'],
			'completed' => ['completed'],
			'all' => ['all'],
			default => throw new InvalidArgumentException('Invalid selection filter'),
		};
		$scope = 'owner-selections:' . $galleryId . ':' . ($linkId ?? 'all') . ':' . $filter . ':id-desc:';
		$before = null;
		if ($cursor !== null && $cursor !== '') {
			[$group, $encoded] = array_pad(explode('.', $cursor, 2), 2, '');
			if (!in_array($group, $groups, true) || $encoded === '') throw new InvalidArgumentException('Invalid cursor');
			$before = $cursors->decode($encoded, $scope . $group);
			if ($group === 'open') $groups = ['open'];
		}
		$rows = [];
		foreach ($groups as $group) {
			$rows = array_merge($rows, $this->repository->selectionPage($galleryId, null, null, $before, $limit + 1 - count($rows), $linkId, $group === 'all' ? null : $group));
			if (count($rows) > $limit) break;
			$before = null;
		}
		$next = null;
		if (count($rows) > $limit) {
			array_pop($rows);
			$last = $rows[$limit - 1];
			$group = $filter === 'all' ? 'all' : (string)$last['status'];
			$next = $group . '.' . $cursors->encode($scope . $group, (int)$last['id']);
		}
		$this->repository->decorateSelections($rows);
		$counts = $this->repository->selectionCounts($galleryId, $linkId);
		return ['items' => $this->presentOwnerSelections($rows), 'total' => $counts[$filter], 'counts' => $counts, 'nextCursor' => $next];
	}

	/**
	 * Client comments for the Studio's Review tab, newest first. Bodies are guest content and stay plain text.
	 *
	 * @return array{items: list<array<string, mixed>>, total: int, nextCursor: ?string}
	 */
	public function ownerCommentPage(Gallery $gallery, int $limit, ?string $cursor, ScopedCursorCodec $cursors, ?int $fileId = null, ?CollaborationActor $threadViewer = null): array {
		$limit = max(1, min(100, $limit));
		$scope = 'owner-comments:' . $gallery->getId() . ($fileId === null ? '' : ':file:' . $fileId);
		$rows = $this->repository->ownerCommentPage($gallery->getId(), $cursors->decode($cursor, $scope), $limit + 1, $fileId);
		$hasMore = count($rows) > $limit;
		if ($hasMore) array_pop($rows);
		$items = array_map(static fn (array $row): array => [
			'id' => (int)$row['id'],
			'fileId' => (int)$row['file_id'],
			'threadId' => $row['parent_id'] === null ? (int)$row['id'] : (int)$row['parent_id'],
			'reply' => $row['parent_id'] !== null,
			'body' => (string)$row['body'],
			'author' => (string)$row['author'],
			'createdAt' => (int)$row['created_at'],
			'annotated' => (bool)$row['annotated'],
			'pinNumber' => $row['pinNumber'] ?? null,
		], $rows);
		$last = $rows === [] ? null : $rows[array_key_last($rows)];
		return ['items' => $this->threads->decorate($gallery, $items, $threadViewer, true), 'total' => $this->repository->ownerCommentCount($gallery->getId(), $fileId), 'nextCursor' => $hasMore && $last !== null ? $cursors->encode($scope, (int)$last['id']) : null];
	}

	public function toggleLike(Gallery $gallery, CollaborationActor $actor, int $fileId): bool {
		return $this->atomic(function () use ($gallery, $actor, $fileId): bool {
			$this->capabilities->assertFeature('likes');
			$settings = $this->assertCollaboration($gallery, $fileId);
			if (!$settings->review->likes) {
				throw new InvalidArgumentException('Likes are disabled');
			}
			$existing = $this->repository->feedbackId($gallery->getId(), $actor->guestId(), $actor->userUid(), $fileId, 'like');
			if ($existing !== null) {
				$this->repository->deleteFeedback($existing);
				$liked = false;
			} else {
				$this->assertQuota('proofing_feedback', $gallery->getId(), $actor, self::MAX_FEEDBACK_PER_GALLERY, self::MAX_FEEDBACK_PER_GALLERY);
				$this->repository->insertFeedback($gallery->getId(), $actor->guestId(), $actor->userUid(), $fileId, 'like', '1', $this->clock->getTime());
				$liked = true;
			}
			$this->event($gallery, $actor, 'like.changed', ['fileId' => $fileId, 'liked' => $liked]);
			return $liked;
		});
	}

	public function saveRating(PublicLink $link, Gallery $gallery, CollaborationActor $actor, int $fileId, int $rating, string $pick): GuestRating {
		if ($link->getGalleryId() !== $gallery->getId()) throw new InvalidArgumentException('Public link does not belong to this gallery');
		$this->assertCollaboration($gallery, $fileId);
		return $this->atomic(function () use ($link, $gallery, $actor, $fileId, $rating, $pick): GuestRating {
			$value = $this->guestRatings->saveForActor($link, $actor, $fileId, $rating, $pick);
			$this->event($gallery, $actor, 'rating.changed', ['fileId' => $fileId]);
			return $value;
		});
	}

	public function setColor(Gallery $gallery, CollaborationActor $actor, int $fileId, ?string $value): void {
		$this->atomic(function () use ($gallery, $actor, $fileId, $value): void {
			$this->capabilities->assertFeature('colors');
			$settings = $this->assertCollaboration($gallery, $fileId);
			if (!$settings->review->colors) {
				throw new InvalidArgumentException('Color states are disabled');
			}
			$enabledLabels = array_values(array_filter(
				$settings->review->colorLabels,
				static fn (string $_label, int $index): bool => $settings->review->colorEnabled[$index],
				ARRAY_FILTER_USE_BOTH,
			));
			if ($value !== null && !in_array($value, $enabledLabels, true)) {
				throw new InvalidArgumentException('Unknown color workflow state');
			}
			$id = $this->repository->feedbackId($gallery->getId(), $actor->guestId(), $actor->userUid(), $fileId, 'color');
			if ($value === null && $id !== null) {
				$this->repository->deleteFeedback($id);
			} elseif ($value !== null && $id === null) {
				$this->assertQuota('proofing_feedback', $gallery->getId(), $actor, self::MAX_FEEDBACK_PER_GALLERY, self::MAX_FEEDBACK_PER_GALLERY);
				$this->repository->insertFeedback($gallery->getId(), $actor->guestId(), $actor->userUid(), $fileId, 'color', $value, $this->clock->getTime());
			} elseif ($value !== null) {
				$this->repository->updateFeedback($id, $value, $this->clock->getTime());
			}
			$this->event($gallery, $actor, 'color.changed', ['fileId' => $fileId, 'value' => $value]);
		});
	}

	/** @param array<string, int>|null $annotation */
	public function addComment(Gallery $gallery, CollaborationActor $actor, int $fileId, string $body, ?array $annotation, ?int $parentId = null): int {
		return $this->atomic(function () use ($gallery, $actor, $fileId, $body, $annotation, $parentId): int {
			$settings = $this->assertCommentingEnabled($gallery);
			if ($parentId !== null) {
				$scope = $settings->review->visibility === FeedbackVisibility::Private ? $this->actorScope($actor) : CollaborationReadScope::all();
				$annotation = $this->threads->replyAnnotation($gallery->getId(), $fileId, $parentId, $scope);
			}
			if ($annotation !== null) $this->capabilities->assertFeature('annotations');
			$this->resolveMedia($gallery, $fileId);
			if ($annotation !== null && !$settings->review->annotations) {
				throw new InvalidArgumentException('Image annotations are disabled');
			}
			if ($annotation !== null && !str_starts_with($this->resolveMedia($gallery, $fileId)->getMimeType(), 'image/')) {
				throw new InvalidArgumentException('Image annotations require an image file');
			}
			$body = trim($body);
			if ($body === '' || mb_strlen($body) > 5000) {
				throw new InvalidArgumentException('Comment must contain between 1 and 5000 characters');
			}
			$this->assertQuota('proofing_comments', $gallery->getId(), $actor, self::MAX_COMMENTS_PER_GALLERY, self::MAX_COMMENTS_PER_GUEST);
			$commentId = $this->repository->insertComment(
				$gallery->getId(), $actor->guestId(), $actor->userUid(), $fileId, $body, $annotation, $this->clock->getTime(), $parentId,
			);
			$this->event($gallery, $actor, 'comment.created', ['fileId' => $fileId, 'commentId' => $commentId]);
			return $commentId;
		});
	}

	public function deleteComment(Gallery $gallery, CollaborationActor $actor, int $commentId): void {
		$this->atomic(function () use ($gallery, $actor, $commentId): void {
			$this->assertCommentingEnabled($gallery);
			$fileId = $this->ownedCommentFileId($gallery, $actor, $commentId);
			$this->threads->assertWritable($gallery->getId(), $commentId);
			if (!$this->repository->deleteComment($gallery->getId(), $actor->guestId(), $actor->userUid(), $commentId, $this->clock->getTime())) {
				throw new InvalidArgumentException('Comment cannot be deleted');
			}
			$this->event($gallery, $actor, 'comment.deleted', ['fileId' => $fileId, 'commentId' => $commentId]);
		});
	}

	public function ownedCommentFileId(Gallery $gallery, CollaborationActor $actor, int $commentId): int {
		$fileId = $this->repository->ownedCommentFileId($gallery->getId(), $actor->guestId(), $actor->userUid(), $commentId);
		if ($fileId === null) throw new InvalidArgumentException('Comment not found');
		return $fileId;
	}

	public function updateComment(Gallery $gallery, CollaborationActor $actor, int $commentId, string $body): void {
		$this->atomic(function () use ($gallery, $actor, $commentId, $body): void {
			$this->assertCommentingEnabled($gallery);
			$fileId = $this->ownedCommentFileId($gallery, $actor, $commentId);
			$this->threads->assertWritable($gallery->getId(), $commentId);
			$body = trim($body);
			if ($body === '' || mb_strlen($body) > 5000) {
				throw new InvalidArgumentException('Comment must contain between 1 and 5000 characters');
			}
			if (!$this->repository->updateComment($gallery->getId(), $actor->guestId(), $actor->userUid(), $commentId, $body, $this->clock->getTime())) {
				throw new InvalidArgumentException('Comment cannot be edited');
			}
			$this->event($gallery, $actor, 'comment.updated', ['fileId' => $fileId, 'commentId' => $commentId]);
		});
	}

	/** @param list<int> $fileIds */
	public function saveSelection(Gallery $gallery, PublicLink $link, CollaborationActor $actor, string $name, string $message, array $fileIds): string {
		return $this->atomic(function () use ($gallery, $link, $actor, $name, $message, $fileIds): string {
			$this->capabilities->assertFeature('selections');
			$this->assertCollaborationMode($gallery);
			if (!$this->settings($gallery)->review->selections) {
				throw new InvalidArgumentException('Selections are disabled');
			}
			$name = trim($name);
			$message = trim($message);
			if ($name === '' || mb_strlen($name) > 120 || mb_strlen($message) > 2000) {
				throw new InvalidArgumentException('Invalid selection name or message');
			}
			$fileIds = array_values(array_unique(array_map('intval', $fileIds)));
			if ($link->getGalleryId() !== $gallery->getId() || $link->getStatus() !== 'active') throw new InvalidArgumentException('Public link not found');
			$current = $this->repository->latestSelectionForLink((int)$gallery->getId(), (int)$link->getId(), $actor->guestId(), $actor->userUid());
			if ($link->getReviewEnabled()) {
				$settings = $this->settings($gallery)->review;
				$maximum = $link->getReviewSelectionMax() ?? $settings->selectionMaximum;
				if ($current !== null && $current['status'] !== 'open') throw new RuleViolationException('review_closed', 'The submitted selection is locked');
				if ($maximum > 0 && count($fileIds) > $maximum) throw new RuleViolationException('selection_maximum', 'Selection exceeds the maximum of ' . $maximum . ' photos', $maximum);
			}
			if (count($fileIds) > 1000) {
				throw new InvalidArgumentException('Selection is too large');
			}
			foreach ($fileIds as $fileId) {
				$this->resolveMedia($gallery, $fileId);
			}
			$this->assertQuota('proofing_selections', $gallery->getId(), $actor, self::MAX_SELECTIONS_PER_GALLERY, self::MAX_SELECTIONS_PER_GUEST);
			$now = $this->clock->getTime();
			if ($current !== null && $current['status'] === 'open' && (int)$current['created_at'] >= $now - self::SELECTION_RETRY_SECONDS
				&& $current['name'] === $name && (string)$current['message'] === $message
				&& $this->repository->selectionFileIds((int)$current['id']) === $fileIds) {
				return (string)$current['public_id'];
			}
			$publicId = $this->uuid();
			$this->repository->insertSelection(
				$gallery->getId(), $actor->guestId(), $actor->userUid(), (int)$link->getId(), $publicId, $name, $message, $fileIds, $now,
			);
			$this->event($gallery, $actor, 'selection.created', ['selectionId' => $publicId, 'count' => count($fileIds)]);
			$this->markResponseReceived($gallery, $now);
			return $publicId;
		});
	}

	private function markResponseReceived(Gallery $gallery, int $now): void {
		$this->repository->markResponseReceived($gallery->getId(), $now);
	}

	/** @return list<array<string, mixed>> */
	public function ownerSelections(Gallery $gallery): array {
		return array_reverse($this->presentOwnerSelections($this->repository->selections($gallery->getId(), null)));
	}

	/**
	 * @param list<string> $fields
	 * @return array{content:string,filename:string,mimeType:string}
	 */
	public function exportOwnerSelection(Gallery $gallery, string $publicId, string $format, array $fields = []): array {
		$fields = SelectionExportFields::owner($fields, $this->capabilities->feature('guestRatings'));
		$root = null;
		$resolve = function (int $id) use ($gallery, &$root): ?File {
			try {
				if ($gallery->getSourceType() === 'collection') return $this->collections->resolveMedia($gallery, $id);
				$root ??= $this->folders->resolveFolder($gallery->getOwnerUid(), $gallery->getFolderId());
				return $this->folders->resolveMediaIn($root, $id);
			} catch (MediaNotFoundException) {
				return null;
			}
		};
		return $this->exportSelection($gallery, null, $publicId, $format, $fields, $resolve);
	}

	/**
	 * @param list<string> $fields
	 * @return array{content:string,filename:string,mimeType:string}
	 */
	public function exportActorSelection(PublicShareContext $context, CollaborationActor $actor, string $publicId, string $format, array $fields): array {
		$fields = SelectionExportFields::reviewer($fields, $this->feedback->effective($context->settings, $context->policy));
		return $this->exportSelection($context->gallery, $actor, $publicId, $format, $fields,
			fn (int $id): ?File => $this->publicMedia->resolveForExport($context, $id));
	}

	/**
	 * @param list<string> $fields
	 * @param callable(int):?File $resolve
	 * @return array{content:string,filename:string,mimeType:string}
	 */
	private function exportSelection(Gallery $gallery, ?CollaborationActor $actor, string $publicId, string $format, array $fields, callable $resolve): array {
		$this->capabilities->assertFeature('selections');
		$row = $this->repository->selection($gallery->getId(), $publicId);
		if ($row === null || ($actor !== null && $this->settings($gallery)->review->visibility === FeedbackVisibility::Private && !$actor->owns($row))) {
			throw new InvalidArgumentException('Selection not found');
		}
		$name = (string)$row['name'];
		return $this->exports->render($name, $format, $this->repository->selectionFileIds((int)$row['id']), $fields, $resolve,
			fn (array $files): array => $this->composeExportRows($gallery, $files, $fields, $name, $actor));
	}

	/**
	 * @param array<int,File> $files
	 * @param list<string> $fields
	 * @return list<list<string>>
	 */
	private function composeExportRows(Gallery $gallery, array $files, array $fields, string $selectionName, ?CollaborationActor $actor): array {
		if (!$files) return [];
		$fileIds = array_keys($files);
		$culls = $actor === null && array_intersect($fields, ['ownerRating', 'ownerPick', 'ownerColor'])
			? $this->culling->forFiles($gallery->getOwnerUid(), $fileIds) : [];
		$aggregates = $actor === null && array_intersect($fields, ['guestAverage', 'guestCount'])
			? array_column($this->guestRatings->aggregate($gallery, $fileIds)['items'], null, 'fileId') : [];
		$ratings = $actor !== null && array_intersect($fields, ['rating', 'pick'])
			? $this->guestRatings->forActorFiles($gallery->getId(), $actor, $fileIds) : [];
		$guestValues = array_column(array_map(static fn (GuestRating $value): array => $value->jsonSerialize(), $ratings), null, 'fileId');
		$comments = $actor === null && in_array('comments', $fields, true) ? $this->repository->commentsByFileIds($gallery->getId(), $fileIds) : [];
		$root = in_array('path', $fields, true) && $gallery->getSourceType() === 'folder'
			? $this->folders->resolveFolder($gallery->getOwnerUid(), $gallery->getFolderId()) : null;
		$result = [];
		foreach ($files as $fileId => $file) {
			$cull = $culls[$fileId] ?? null;
			$values = [];
			foreach ($fields as $field) {
				$values[] = (string)match ($field) {
					'filename' => $file->getName(),
					'path' => $root === null ? $file->getName() : $root->getRelativePath($file->getPath()),
					'mimeType' => $file->getMimeType(),
					'size' => (int)$file->getSize(),
					'modifiedAt' => gmdate(DATE_ATOM, $file->getMTime()),
					'ownerRating' => $cull?->getRating() ?? 0,
					'ownerPick' => $cull?->getPickState() ?? 'none',
					'ownerColor' => $cull?->getColor() ?? 'none',
					'guestAverage' => $aggregates[$fileId]['average'] ?? '',
					'guestCount' => $aggregates[$fileId]['count'] ?? 0,
					'selection' => $selectionName,
					'comments' => implode(' | ', $comments[$fileId] ?? []),
					'rating' => $guestValues[$fileId]['rating'] ?? 0,
					'pick' => $guestValues[$fileId]['pick'] ?? 'none',
					default => throw new InvalidArgumentException('Unknown export field'),
				};
			}
			$result[] = $values;
		}
		return $result;
	}

	public function updateOwnerSelection(Gallery $gallery, string $publicId, ?string $name, ?string $status): void {
		$this->atomic(function () use ($gallery, $publicId, $name, $status): void {
			$selection = $this->repository->selection($gallery->getId(), $publicId);
			if ($selection === null) throw new InvalidArgumentException('Selection not found');
			if ($name === null && $status === null) throw new InvalidArgumentException('Missing selection change');
			if ($name !== null) {
				$name = trim($name);
				if ($name === '' || mb_strlen($name) > 120) throw new InvalidArgumentException('Invalid selection name');
			}
			// Older clients echo the current status when renaming a selection.
			if ($status === $selection['status']) $status = null;
			if ($status !== null && !in_array($status, ['open', 'completed'], true)) throw new InvalidArgumentException('Invalid selection status');
			if ($status === null && ($name === null || $name === $selection['name'])) return;
			$now = $this->clock->getTime();
			if (!$this->repository->updateSelection((int)$selection['id'], $selection['status'], $name, $status, $now)) {
				throw new InvalidArgumentException('Selection is locked or has changed');
			}
			$this->repository->insertOwnerEvent(
				$gallery->getId(), $selection['guest_id'] === null ? null : (int)$selection['guest_id'], $gallery->getOwnerUid(),
				'selection.updated', ['selectionId' => $publicId], $now, $selection['actor_uid'],
			);
		});
	}

	public function deleteOwnerSelection(Gallery $gallery, string $publicId): void {
		$this->atomic(function () use ($gallery, $publicId): void {
			$selection = $this->repository->selection($gallery->getId(), $publicId);
			if ($selection === null) throw new InvalidArgumentException('Selection not found');
			if (!$this->repository->deleteSelection((int)$selection['id'], $selection['status'])) throw new InvalidArgumentException('Selection is locked or has changed');
			$this->repository->insertOwnerEvent(
				$gallery->getId(), $selection['guest_id'] === null ? null : (int)$selection['guest_id'], $gallery->getOwnerUid(),
				'selection.deleted', ['selectionId' => $publicId, 'deleted' => true], $this->clock->getTime(), $selection['actor_uid'],
			);
		});
	}

	private function settings(Gallery $gallery): GallerySettings {
		return GallerySettings::fromArray(json_decode($gallery->getSettings(), true, flags: JSON_THROW_ON_ERROR));
	}

	private function assertQuota(string $table, int $galleryId, CollaborationActor $actor, int $galleryLimit, int $guestLimit): void {
		if ($this->repository->hasAtLeastRows($table, $galleryId, $galleryLimit)
			|| $this->repository->hasAtLeastRows($table, $galleryId, $guestLimit, $actor->guestId(), $actor->userUid())) {
			throw new InvalidArgumentException('Collaboration data limit reached');
		}
	}

	private function assertCollaboration(Gallery $gallery, int $fileId): GallerySettings {
		$settings = $this->assertCollaborationMode($gallery);
		$this->resolveMedia($gallery, $fileId);
		return $settings;
	}

	private function assertCommentingEnabled(Gallery $gallery): GallerySettings {
		$this->capabilities->assertFeature('comments');
		$settings = $this->assertCollaborationMode($gallery);
		if (!$settings->review->comments) {
			throw new InvalidArgumentException('Comments are disabled');
		}
		return $settings;
	}

	private function resolveMedia(Gallery $gallery, int $fileId): \OCP\Files\File {
		try {
			return $gallery->getSourceType() === 'collection'
				? $this->collections->resolveMedia($gallery, $fileId)
				: $this->folders->resolveMedia($gallery->getOwnerUid(), $gallery->getFolderId(), $fileId);
		} catch (\Throwable) {
			throw new InvalidArgumentException('Media file is unavailable');
		}
	}

	public function assertMediaAvailable(Gallery $gallery, int $fileId): void {
		$this->resolveMedia($gallery, $fileId);
	}

	private function assertCollaborationMode(Gallery $gallery): GallerySettings {
		$settings = $this->settings($gallery);
		if ($settings->mode !== GalleryMode::Collaboration) {
			throw new InvalidArgumentException('Collaboration is disabled');
		}
		return $settings;
	}

	/** @param list<array<string, mixed>> $rows
	 * @return list<array<string, mixed>>
	 */
	private function presentComments(array $rows, ?CollaborationActor $viewer): array {
		return array_map(
			static fn (array $row): array => [
				'id' => (int)$row['id'],
				'fileId' => (int)$row['file_id'],
				'body' => $row['body'],
				'threadId' => $row['parent_id'] === null ? (int)$row['id'] : (int)$row['parent_id'],
				'createdAt' => (int)$row['created_at'],
				'editedAt' => $row['edited_at'] === null ? null : (int)$row['edited_at'],
				'deletedAt' => $row['deleted_at'] === null ? null : (int)$row['deleted_at'],
				'mine' => $viewer !== null && $viewer->owns($row),
				'author' => (string)$row['author'],
				'annotations' => $row['annotations'],
			],
			$rows,
		);
	}

	/** @param list<array<string, mixed>> $rows
	 * @return list<array<string, mixed>>
	 */
	private function presentOwnerSelections(array $rows): array {
		$bound = $this->repository->boundSelections(array_map(static fn (array $row): int => (int)$row['id'], $rows));
		$items = $this->presentSelections($rows, null);
		foreach ($rows as $index => $row) {
			$items[$index]['reviewLocked'] = $row['status'] === 'submitted' || isset($bound[(int)$row['id']]);
		}
		return $items;
	}

	/** @param list<array<string, mixed>> $rows
	 * @return list<array<string, mixed>>
	 */
	private function presentSelections(array $rows, ?CollaborationActor $viewer): array {
		return array_map(static fn (array $row): array => [
			'id' => $row['public_id'],
			'name' => $row['name'],
			'message' => $row['message'],
			'status' => $row['status'],
			'fileIds' => $row['fileIds'],
			'createdAt' => (int)$row['created_at'],
			'updatedAt' => (int)$row['updated_at'],
			'publicLinkId' => isset($row['public_link_id']) ? (int)$row['public_link_id'] : null,
			'mine' => $viewer !== null && $viewer->owns($row),
			'author' => (string)$row['author'],
		], $rows);
	}

	/** @param array<string, mixed> $payload */
	private function event(Gallery $gallery, CollaborationActor $actor, string $type, array $payload): void {
		$now = $this->clock->getTime();
		$eventId = $this->repository->insertEvent($gallery->getId(), $actor->guestId(), $actor->userUid(), $type, $payload, $now);
		$staged = $this->notifications->stage($gallery, $eventId, $type, $now);
		$this->stagedActivities[] = [
			'gallery' => $gallery,
			'type' => $type,
			'createdAt' => $now,
			'recipients' => $staged['recipients'],
			'nativeStateIds' => $staged['nativeStateIds'],
		];
	}

	private function actorScope(CollaborationActor $actor): CollaborationReadScope {
		return $actor->guestId() !== null
			? CollaborationReadScope::guest($actor->guestId())
			: CollaborationReadScope::user($actor->userUid() ?? '');
	}

	private function atomic(callable $callback): mixed {
		$ownsTransaction = !$this->db->inTransaction();
		$activityOffset = count($this->stagedActivities);
		if ($ownsTransaction) $this->db->beginTransaction();
		try {
			$result = $callback();
			if ($ownsTransaction) $this->db->commit();
		} catch (\Throwable $exception) {
			if ($ownsTransaction) $this->db->rollBack();
			array_splice($this->stagedActivities, $activityOffset);
			throw $exception;
		}
		if (!$ownsTransaction) {
			// The outer transaction owns publication. Native states remain pending for
			// the background dispatcher; never retain them for an unrelated request.
			array_splice($this->stagedActivities, $activityOffset);
			return $result;
		}
		$activities = array_splice($this->stagedActivities, $activityOffset);
		foreach ($activities as $activity) {
			$this->notifications->publishActivity(
				$activity['gallery'],
				$activity['type'],
				$activity['createdAt'],
				$activity['recipients'],
				$activity['nativeStateIds'],
			);
		}
		return $result;
	}

	private function uuid(): string {
		$hex = bin2hex(random_bytes(16));
		return sprintf('%s-%s-4%s-%s%s-%s', substr($hex, 0, 8), substr($hex, 8, 4), substr($hex, 13, 3), dechex((hexdec($hex[16]) & 3) | 8), substr($hex, 17, 3), substr($hex, 20, 12));
	}
}
