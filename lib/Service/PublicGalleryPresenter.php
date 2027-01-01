<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Dto\PublicShareContext;
use OCA\ProofingGallery\Db\EventWaveRepository;
use OCA\ProofingGallery\Db\KioskRepository;

final class PublicGalleryPresenter {
	public function __construct(private FeedbackPolicyService $feedback, private CapabilityPolicyService $capabilities, private GalleryArtworkService $artwork, private PublicMediaResolver $publicMedia, private MediaMetadataService $metadata, private VideoTranscodeService $videoTranscodes, private KioskRepository $kiosks, private EventWaveRepository $waves) {}
	/** @return array<string, mixed> */
	public function present(PublicShareContext $context, \OCA\ProofingGallery\Dto\PublicGalleryPage $page): array {
		$items = $page->items; $total = $page->total; $offset = $page->offset;
		$query = $page->query;
		$limit = $query->limit; $path = $query->path; $search = $query->search;
		$sortBy = $query->sortBy; $sortDirection = $query->sortDirection; $groupBy = $query->groupBy;
		$nextCursor = $page->nextCursor; $previousCursor = $page->previousCursor;
		$groups = $page->groups; $indexState = $page->indexState; $scope = $page->scope; $focusIndex = $page->focusIndex;
		$gallery = $context->gallery;
		$settings = $this->feedback->publicSettings($context->settings, $context->policy);
		$effective = $this->capabilities->effective($settings);
		$serialized = $settings->jsonSerialize();
		$serialized['presentation']['heroFileId'] = $this->artwork->publicHeroFileId($context);
		$serialized['presentation']['coverFileId'] = null;
		$sections = [];
		foreach ($serialized['presentation']['story']['sections'] ?? [] as $section) {
			$hadMedia = ($section['mediaIds'] ?? []) !== [];
			$section['mediaIds'] = array_values(array_filter(
				$section['mediaIds'] ?? [],
				fn (mixed $fileId): bool => is_int($fileId) && $this->publicMedia->allows($context, $fileId),
			));
			// The text belongs to photos this link does not show, for example another family's.
			if (!$hadMedia || $section['mediaIds'] !== []) $sections[] = $section;
		}
		$serialized['presentation']['story']['sections'] = $sections;
		$storyItems = $this->storyItems($context, $serialized, $items);
		if (!$effective['downloads']['allowed']) {
			$serialized['delivery']['downloadScope'] = 'none';
		}
		if (!$effective['guestUploads']['allowed']) {
			$serialized['delivery']['guestUploads'] = false;
		}
		if ($context->link->getPublicLocale() !== null) $serialized['publicLocale'] = $context->link->getPublicLocale();
		$this->addPlayback($context, $items);
		$this->addPlayback($context, $storyItems);
		return [
			'gallery' => [
				'id' => $gallery->getId(),
				'title' => $gallery->getTitle(),
				'deliveryMode' => $gallery->getDeliveryMode(),
				'liveUpdates' => $this->kiosks->forGallery((int)$gallery->getId()) !== null,
				// The photographer marked the gallery finished: guests see their delivery, not the proofing prompt.
				'delivered' => $gallery->getWorkflowState() === 'completed',
				'eventDelivery' => $gallery->getDeliveryMode() === 'event' ? $this->eventDelivery((int)$gallery->getId(), (int)$context->link->getId()) : null,
				'settings' => $serialized,
				'effectiveCapabilities' => $effective,
			],
			'items' => $items,
			's' => $storyItems,
			'total' => $total,
			'mediaTotal' => $page->mediaTotal ?? $total,
			'mediaOffset' => $page->mediaOffset ?? $offset,
			'limit' => $limit,
			'offset' => $offset,
			'page' => intdiv($offset, $limit) + 1,
			'pageSize' => $limit,
			'pageCount' => max(1, (int)ceil($total / $limit)),
			'focusIndex' => $focusIndex,
			'previousCursor' => $previousCursor,
			'nextCursor' => $nextCursor,
			'path' => $path,
			'groups' => $groups,
			'indexState' => $indexState,
			'scope' => $scope,
			'view' => compact('search', 'sortBy', 'sortDirection', 'groupBy'),
		];
	}

	/**
	 * Where personal links stand, so the shared main link can say "on their way" or "sent" without naming recipients.
	 * A released wave also says when it went out and whether guests were emailed, so the page never
	 * promises an email that was not sent.
	 * A released, emailed delivery lets guests on the main link ask for their link again.
	 * @return array{state: 'waiting'|'scheduled'|'sending'|'released', releaseAt: ?int, sentAt?: int, emailed?: bool, linkRequest?: bool}
	 */
	private function eventDelivery(int $galleryId, int $linkId): array {
		$scheduled = null;
		foreach ($this->waves->gallery($galleryId) as $wave) {
			$status = (string)$wave['status'];
			if (in_array($status, ['releasing', 'released', 'partial_failed'], true)) {
				$emailed = (bool)$wave['send_invitations'];
				// Until the background job has worked through the wave, its emails are not out yet.
				if ($status === 'releasing' && $emailed) return ['state' => 'sending', 'releaseAt' => null];
				return ['state' => 'released', 'releaseAt' => null, 'sentAt' => (int)($wave['release_at'] ?? $wave['updated_at']), 'emailed' => $emailed, 'linkRequest' => $emailed && !$this->waves->isRecipientLink($galleryId, $linkId)];
			}
			if ($status === 'scheduled' && $wave['release_at'] !== null) $scheduled = min($scheduled ?? PHP_INT_MAX, (int)$wave['release_at']);
		}
		return $scheduled === null ? ['state' => 'waiting', 'releaseAt' => null] : ['state' => 'scheduled', 'releaseAt' => $scheduled];
	}

	/** @param array<string, mixed> $settings
	 * @param list<array<string, mixed>> $pageItems
	 * @return list<array<string, mixed>>
	 */
	private function storyItems(PublicShareContext $context, array $settings, array $pageItems): array {
		$pageIds = array_fill_keys(array_map(static fn (array $item): int => (int)$item['id'], $pageItems), true);
		$storyIds = array_values(array_unique(array_merge(...array_map(
			static fn (array $section): array => $section['mediaIds'] ?? [],
			$settings['presentation']['story']['sections'] ?? [],
		))));
		$files = [];
		foreach ($storyIds as $fileId) {
			if (isset($pageIds[$fileId])) continue;
			try {
				$files[$fileId] = $this->publicMedia->resolve($context, $fileId);
			} catch (\Throwable) {
				// Removed, unreadable or out-of-scope story media stays private.
			}
		}
		$publicById = $this->metadata->publicItems(array_values($files), $settings['metadata']['publicFields']);
		$items = [];
		foreach ($files as $fileId => $file) {
			$public = $publicById[$fileId] ?? null;
			if ($public === null) continue;
			$items[] = [
				'id' => $fileId, 'name' => $file->getName(), 'mimeType' => $file->getMimeType(),
				'size' => (int)$file->getSize(), 'modifiedAt' => $file->getMTime(), 'etag' => $file->getEtag(), 'folder' => false,
				'metadata' => $public['metadata'],
				...$public['geometry'],
			];
		}
		return $items;
	}

	/** @param list<array<string, mixed>> $items */
	private function addPlayback(PublicShareContext $context, array &$items): void {
		$originals = $this->capabilities->feature('downloads') && !$context->share->getHideDownload()
			&& $context->settings->delivery->downloadScope->restrict($context->policy->downloadScope)->allowsIndividual();
		foreach ($items as &$item) {
			if (!str_starts_with((string)($item['mimeType'] ?? ''), 'video/')) continue;
			try {
				$file = $this->publicMedia->resolve($context, (int)$item['id']);
				$item['playback'] = $this->videoTranscodes->request(
					$context->gallery->getOwnerUid(), $file, $originals && SourceSharingRights::mayDownload($file),
				);
			} catch (\Throwable) {
				$item['playback'] = ['state' => 'unavailable', 'playable' => false];
			}
		}
		unset($item);
	}

}
