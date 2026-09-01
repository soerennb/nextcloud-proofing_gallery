<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Dto\GallerySettings;
use OCP\Files\NotFoundException;

final class PublicLinkScopeService {
	public function normalize(string $path): string {
		$path = trim($path, '/');
		if (str_contains($path, "\0") || in_array('..', explode('/', $path), true)) {
			throw new NotFoundException('Invalid gallery path');
		}
		return $path;
	}

	public function indexPath(PublicLink $link, string $guestPath): string {
		if ($this->isMultiRoot($link)) return $this->normalize($guestPath);
		return implode('/', array_filter([
			$this->normalize($link->getStartPath()),
			$this->normalize($guestPath),
		], static fn (string $part): bool => $part !== ''));
	}

	/** @return list<string> */
	public function roots(PublicLink $link): array {
		$roots = $link->allowedRootList();
		if ($roots !== []) return array_values(array_unique(array_map($this->normalize(...), $roots)));
		return [$this->normalize($link->getStartPath())];
	}

	public function isMultiRoot(PublicLink $link): bool {
		return $link->allowedRootList() !== [];
	}

	/** A folder is visible when it is an allowed root, below one, or leads to one. */
	public function visiblePath(PublicLink $link, string $path): bool {
		try { $path = $this->normalize($path); } catch (NotFoundException) { return false; }
		foreach ($this->roots($link) as $root) {
			if ($path === $root || str_starts_with($path, $root . '/') || ($path !== '' && str_starts_with($root, $path . '/'))) return true;
		}
		return $path === '';
	}

	public function contains(PublicLink $link, GallerySettings $settings, string $relativeFilePath): bool {
		try {
			$relativeFilePath = $this->normalize($relativeFilePath);
		} catch (NotFoundException) {
			return false;
		}
		$matchedRoot = null;
		foreach ($this->roots($link) as $root) {
			if ($root === '' || $relativeFilePath === $root || str_starts_with($relativeFilePath, $root . '/')) {
				$matchedRoot = $root;
				break;
			}
		}
		if ($matchedRoot === null) return false;
		if ($this->isMultiRoot($link) || $link->getViewMode() === 'recursive' || $settings->navigation->folders) return true;
		return trim(dirname($relativeFilePath), './') === $matchedRoot;
	}
}
