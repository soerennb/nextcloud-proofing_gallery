<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;

/**
 * Bounds concurrent ZIP downloads (selections and whole galleries) per gallery. Every archive
 * is streamed through PHP and holds a worker until it ends, so a popular gallery must not be
 * able to occupy all workers. Slots are exclusive locks of Nextcloud's locking provider
 * (Redis with memcache.locking, otherwise the database); a crashed request releases its slot
 * when the lock expires (filelocking.ttl). Single originals are not limited here.
 */
final class GalleryDownloadSlots {
	public const MAX_CONCURRENT_ARCHIVES = 3;

	public function __construct(private ILockingProvider $locks) {
	}

	/**
	 * Takes a free slot. The returned release is idempotent and also runs at shutdown, so a
	 * client that disconnects mid-stream frees the slot as well.
	 *
	 * @return (\Closure(): void)|null null when every slot is in use
	 */
	public function acquire(int $galleryId): ?\Closure {
		for ($slot = 0; $slot < self::MAX_CONCURRENT_ARCHIVES; $slot++) {
			$path = $this->path($galleryId, $slot);
			try {
				$this->locks->acquireLock($path, ILockingProvider::LOCK_EXCLUSIVE, 'gallery download slot');
			} catch (LockedException) {
				continue;
			}
			$released = false;
			$release = function () use (&$released, $path): void {
				if ($released) return;
				$released = true;
				try {
					$this->locks->releaseLock($path, ILockingProvider::LOCK_EXCLUSIVE);
				} catch (\Throwable) {
					// The lock expires on its own.
				}
			};
			register_shutdown_function($release);
			return $release;
		}
		return null;
	}

	public function busy(int $galleryId): bool {
		for ($slot = 0; $slot < self::MAX_CONCURRENT_ARCHIVES; $slot++) {
			if (!$this->locks->isLocked($this->path($galleryId, $slot), ILockingProvider::LOCK_EXCLUSIVE)) return false;
		}
		return true;
	}

	private function path(int $galleryId, int $slot): string {
		return 'proofing_gallery/archive-download/' . $galleryId . '/' . $slot;
	}
}
