<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Dto\PublicShareContext;
use OCA\ProofingGallery\Exception\MediaNotFoundException;
use OCP\Files\File;
use OCP\Files\NotFoundException;

final class PublicMediaResolver {
	public function __construct(
		private CollectionService $collections,
		private MediaTypePolicy $mediaTypes,
		private PublicMediaVisibility $visibility,
	) {
	}

	public function resolve(PublicShareContext $context, int $fileId): File {
		$file = $this->resolveInScope($context, $fileId);
		if (!$this->visibility->allows($context, $fileId)) throw new NotFoundException('Media file not found');
		return $file;
	}

	/** @param list<int> $fileIds
	 * @return array<int, File> */
	public function resolveMany(PublicShareContext $context, array $fileIds): array {
		$this->prime($context, $fileIds);
		$files = [];
		if ($context->gallery->getSourceType() === 'collection') {
			if ($context->link->getStartPath() !== '') return [];
			foreach ($this->collections->resolveMediaMany($context->gallery, $fileIds) as $id => $file) {
				if ($this->mediaTypes->supports($file) && $this->visibility->allows($context, $id)) $files[$id] = $file;
			}
			return $files;
		}
		foreach (array_unique($fileIds) as $fileId) {
			foreach ($context->root->getById($fileId) as $node) {
				if ($node instanceof File && $this->nodeInScope($context, $node) && $this->visibility->allows($context, (int)$node->getId())) $files[(int)$node->getId()] = $node;
			}
		}
		return $files;
	}

	/** @param list<int> $fileIds */
	public function prime(PublicShareContext $context, array $fileIds): void {
		$this->visibility->prime($context, $fileIds);
	}

	public function resolveForExport(PublicShareContext $context, int $fileId): ?File {
		try {
			$file = $this->resolveInScope($context, $fileId, true);
			if (!$this->visibility->allows($context, $fileId)) throw new NotFoundException();
			return $file;
		} catch (MediaNotFoundException) {
			return null;
		} catch (NotFoundException) {
			throw new \InvalidArgumentException('Selection not found');
		}
	}

	private function resolveInScope(PublicShareContext $context, int $fileId, bool $export = false): File {
		if ($context->gallery->getSourceType() === 'collection') {
			if ($context->link->getStartPath() !== '') throw new NotFoundException('Media file not found');
			try {
				$file = $this->collections->resolveMedia($context->gallery, $fileId);
			} catch (\Throwable $exception) {
				if ($export) throw $exception;
				throw new NotFoundException('Media file not found');
			}
			if (!$this->mediaTypes->supports($file)) throw new NotFoundException('Media file not found');
			return $file;
		}
		$nodes = $context->root->getById($fileId);
		if ($export && !$nodes && $context->link->getStartPath() === '') throw new MediaNotFoundException();
		foreach ($nodes as $node) {
			if ($node instanceof File && $this->nodeInScope($context, $node)) return $node;
		}
		throw new NotFoundException('Media file not found');
	}

	private function nodeInScope(PublicShareContext $context, File $file): bool {
		if (!$this->mediaTypes->visibleFile($context->root, $file) || !SourceSharingRights::mayPublish($file)) return false;
		if (!$context->scope->multiRoot) return true;
		$prefix = rtrim($context->root->getPath(), '/') . '/';
		$relative = str_starts_with($file->getPath(), $prefix) ? substr($file->getPath(), strlen($prefix)) : '';
		return $context->scope->contains($relative, $context->link->getViewMode() === 'recursive' || $context->settings->navigation->folders);
	}

	public function allows(PublicShareContext $context, int $fileId): bool {
		try {
			$this->resolve($context, $fileId);
			return true;
		} catch (NotFoundException) {
			return false;
		}
	}
}
