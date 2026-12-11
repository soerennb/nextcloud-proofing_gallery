<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Http\SlotZipResponse;
use OCA\ProofingGallery\Service\GalleryDownloadSlots;
use OCP\AppFramework\Http\IOutput;
use OCP\IRequest;
use OCP\Lock\ILockingProvider;
use OCP\Lock\LockedException;
use PHPUnit\Framework\TestCase;

final class GalleryDownloadSlotsTest extends TestCase {
	/** @var array<string, true> */
	private array $held = [];

	public function testAllowsThreeArchivesPerGalleryAndFreesASlotOnRelease(): void {
		$slots = new GalleryDownloadSlots($this->locks());
		$releases = [$slots->acquire(7), $slots->acquire(7), $slots->acquire(7)];

		self::assertNotContains(null, $releases);
		self::assertTrue($slots->busy(7));
		self::assertNull($slots->acquire(7));
		self::assertNotNull($slots->acquire(8), 'Other galleries keep their own slots');

		$releases[1]();
		$releases[1]();
		self::assertFalse($slots->busy(7));
		self::assertNotNull($slots->acquire(7));
		self::assertNull($slots->acquire(7));
	}

	public function testZipResponseReleasesItsSlotWhenStreamingEnds(): void {
		$released = 0;
		$response = new SlotZipResponse($this->createMock(IRequest::class), 'gallery.zip', function () use (&$released): void { $released++; });
		// Streaming fails here (no Nextcloud runtime); the slot must be freed all the same.
		try {
			$response->callback($this->createMock(IOutput::class));
		} catch (\Throwable) {
		}

		self::assertSame(1, $released);
	}

	private function locks(): ILockingProvider {
		$locks = $this->createMock(ILockingProvider::class);
		$locks->method('acquireLock')->willReturnCallback(function (string $path): void {
			if (isset($this->held[$path])) throw new LockedException($path);
			$this->held[$path] = true;
		});
		$locks->method('releaseLock')->willReturnCallback(function (string $path): void { unset($this->held[$path]); });
		$locks->method('isLocked')->willReturnCallback(fn (string $path): bool => isset($this->held[$path]));
		return $locks;
	}
}
