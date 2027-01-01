<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Domain\DownloadScope;
use OCA\ProofingGallery\Service\EventDownloadPolicyBatch;
use OCA\ProofingGallery\Service\NativeShareRollback;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Share\Exceptions\ShareNotFound;
use OCP\Share\IManager;
use OCP\Share\IShare;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

final class EventDownloadPolicyBatchTest extends TestCase {
	private function link(int $id): PublicLink {
		$link = new PublicLink();
		$link->setId($id);
		$link->setName('Recipient ' . $id);
		$link->setToken('token-' . $id);
		$link->setCoreShareId($id);
		return $link;
	}

	private function share(int $id): IShare {
		$share = $this->createMock(IShare::class);
		$share->method('getId')->willReturn((string)$id);
		$share->method('getHideDownload')->willReturn(false);
		return $share;
	}

	private function batch(IManager $shares): EventDownloadPolicyBatch {
		return new EventDownloadPolicyBatch($shares, $this->createStub(ITimeFactory::class), new NativeShareRollback($shares, new NullLogger()));
	}

	public function testMissingShareDoesNotStopBatchAndRetryOnlyTouchesSelectedLink(): void {
		$links = array_map($this->link(...), range(1, 5));
		$links[3]->setIsPrimary(true);
		$links[4]->setStatus('inactive');
		$shares = $this->createMock(IManager::class);
		$lookups = [];
		$shares->method('getShareByToken')->willReturnCallback(function (string $token) use (&$lookups): IShare {
			$lookups[] = $token;
			if (count($lookups) === 2) throw new ShareNotFound('Unavailable');
			return $this->share((int)substr($token, 6));
		});
		$shares->expects(self::exactly(3))->method('updateShare')->willReturnArgument(0);
		$saved = [];
		$save = static function (PublicLink $link) use (&$saved): void {
			self::assertSame('selection', json_decode($link->getPolicy(), true)['downloadScope']);
			$saved[] = $link->getId();
		};
		$batch = $this->batch($shares);
		$result = $batch->apply($links, DownloadScope::Selection, null, $save);
		self::assertSame([2, 1, 2], [$result['updated'], $result['failed'], $result['skipped']]);
		self::assertSame([null, 'share_missing', null], array_column($result['results'], 'error'));
		self::assertSame([1, 3], $saved);
		$retry = $batch->apply($links, DownloadScope::Selection, [2], $save);
		self::assertSame([1, 0, 0], [$retry['updated'], $retry['failed'], $retry['skipped']]);
		self::assertSame(['token-1', 'token-2', 'token-3', 'token-2'], $lookups);
		self::assertSame([1, 3, 2], $saved);
	}

	public function testInvalidTargetSetDoesNotWriteAnything(): void {
		$shares = $this->createMock(IManager::class);
		$shares->expects(self::never())->method('getShareByToken');
		$links = [$this->link(1), $this->link(2), $this->link(3)];
		$links[1]->setIsPrimary(true);
		$links[2]->setStatus('revoked');
		foreach ([[], [1, 2], [1, 3], [1, 99], [1, 1]] as $ids) {
			try {
				$this->batch($shares)->apply($links, DownloadScope::None, $ids, static fn () => self::fail());
				self::fail('Expected validation failure');
			} catch (\InvalidArgumentException) {
				self::assertTrue(true);
			}
		}
	}

	public function testDatabaseFailureRestoresOnlyDownloadSettingAndReportsFailedRestoration(): void {
		foreach ([false, true] as $failRestore) {
			$share = $this->share(1);
			$settings = [];
			$share->expects(self::exactly(2))->method('setHideDownload')->willReturnCallback(static function (bool $hide) use (&$settings, $share): IShare {
				$settings[] = $hide;
				return $share;
			});
			$shares = $this->createMock(IManager::class);
			$shares->method('getShareByToken')->willReturn($share);
			$shares->expects(self::exactly(2))->method('updateShare')->willReturnCallback(static function () use (&$settings, $failRestore, $share): IShare {
				if ($failRestore && count($settings) === 2) throw new \RuntimeException('Restore failed');
				return $share;
			});
			$result = $this->batch($shares)->apply([$this->link(1)], DownloadScope::None, null, static fn () => throw new \RuntimeException('DB write failed'));
			self::assertSame([true, false], $settings);
			self::assertSame([0, 1], [$result['updated'], $result['failed']]);
			self::assertSame($failRestore ? 'restore_failed' : 'policy_save_failed', $result['results'][0]['error']);
		}
	}
}
