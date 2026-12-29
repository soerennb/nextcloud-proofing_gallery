<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use InvalidArgumentException;
use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Dto\GallerySettings;

final class GalleryInputValidator {
	public function __construct(
		private FolderService $folders,
		private CollectionService $collections,
		private DesignAssetService $designAssets,
	) {
	}

	public function validateTitle(string $title): string {
		$title = trim($title);
		if ($title === '' || mb_strlen($title) > 255) {
			throw new InvalidArgumentException('Title must contain 1 to 255 characters');
		}
		return $title;
	}

	/** Editors shape the gallery; what clients may download, the watermark and automatic revoking or archiving stay with the owner. */
	public function assertEditorChanges(GallerySettings $current, GallerySettings $changed): void {
		if (self::ownerSettings($current) !== self::ownerSettings($changed)) {
			throw new InvalidArgumentException('Only the gallery owner may change downloads, the watermark or automation');
		}
	}

	/** @return array<string, mixed> */
	private static function ownerSettings(GallerySettings $settings): array {
		return [
			'downloadScope' => $settings->delivery->downloadScope->value,
			'contactSheet' => $settings->delivery->contactSheet,
			'lifecycle' => $settings->lifecycle->jsonSerialize(),
			...array_filter($settings->presentation->jsonSerialize(), static fn (string $key): bool => str_starts_with($key, 'watermark'), ARRAY_FILTER_USE_KEY),
		];
	}

	public function assertPresentationAssets(Gallery $gallery, GallerySettings $settings, ?GallerySettings $previous = null): void {
		// The stored title image is checked even while another source is selected, so no unchecked file ID is ever saved.
		$ids = [$settings->presentation->coverFileId, GalleryArtworkService::heroFileId($settings->presentation), $settings->presentation->logoFileId, $settings->presentation->heroFileId];
		$previousIds = $previous === null ? [] : [$previous->presentation->coverFileId, GalleryArtworkService::heroFileId($previous->presentation), $previous->presentation->logoFileId, $previous->presentation->heroFileId];
		foreach ($ids as $index => $fileId) {
			if ($fileId === null || ($previous !== null && $previousIds[$index] === $fileId)) continue;
			if ($gallery->getSourceType() === 'collection' && $gallery->getId() === null) {
				throw new InvalidArgumentException('An empty collection cannot reference gallery artwork');
			}
			try {
				$file = $gallery->getSourceType() === 'collection'
					? $this->collections->resolveMedia($gallery, $fileId)
					: $this->folders->resolveMedia($gallery->getOwnerUid(), $gallery->getFolderId(), $fileId);
			} catch (\OCA\ProofingGallery\Exception\FolderAccessException|\OCP\Files\NotFoundException|\OCP\AppFramework\Db\DoesNotExistException $exception) {
				throw new InvalidArgumentException('Gallery artwork must be an image inside the gallery source', previous: $exception);
			}
			if (!str_starts_with($file->getMimeType(), 'image/')) {
				throw new InvalidArgumentException('Gallery artwork must be an image inside the gallery source');
			}
		}
		foreach ([
			[$settings->presentation->logoAssetId, 'logo'],
			[$settings->presentation->watermarkImageAssetId, 'watermark'],
		] as [$assetId, $kind]) {
			if ($assetId === null) continue;
			try {
				$this->designAssets->owned($gallery->getOwnerUid(), $assetId, $kind);
			} catch (\OCP\Files\NotFoundException|\OCP\AppFramework\Db\DoesNotExistException $exception) {
				throw new InvalidArgumentException('Design assets must belong to the gallery owner and match their intended use', previous: $exception);
			}
		}
	}
}
