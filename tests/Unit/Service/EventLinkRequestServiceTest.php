<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Db\EventWaveRepository;
use OCA\ProofingGallery\Service\EventLinkRequestService;
use OCP\BackgroundJob\IJobList;
use OCP\ICache;
use OCP\ICacheFactory;
use OCP\IDBConnection;
use OCP\Security\ICrypto;
use PHPUnit\Framework\TestCase;

final class EventLinkRequestServiceTest extends TestCase {
	public function testResendsOnlyToTheInvitedAddressAndNotRightAfterAnInvitation(): void {
		$recipients = [
			['id' => 1, 'email_cipher' => 'enc:anna@example.org', 'invited_at' => 1000],
			['id' => 2, 'email_cipher' => 'enc:Ben@Example.org ', 'invited_at' => 1000],
			['id' => 3, 'email_cipher' => 'enc:ben@example.org', 'invited_at' => 9500],
			['id' => 4, 'email_cipher' => 'broken', 'invited_at' => null],
		];
		$decrypt = static function (string $value): string {
			if (!str_starts_with($value, 'enc:')) throw new \RuntimeException('bad cipher');
			return substr($value, 4);
		};
		// Case and surrounding spaces do not matter; recipient 3 was invited less than RESEND_GAP ago.
		self::assertSame([2], EventLinkRequestService::matchingRecipients(' BEN@example.org', $recipients, $decrypt, 10000));
		self::assertSame([], EventLinkRequestService::matchingRecipients('nobody@example.org', $recipients, $decrypt, 10000));
		self::assertSame([2, 3], EventLinkRequestService::matchingRecipients('ben@example.org', $recipients, $decrypt, 10000, 0));
	}

	public function testAdmitsEachAddressOncePerWindowAndCapsTheGallery(): void {
		$store = [];
		$cache = $this->createMock(ICache::class);
		$cache->method('get')->willReturnCallback(static function (string $key) use (&$store) { return $store[$key] ?? null; });
		$cache->method('set')->willReturnCallback(static function (string $key, mixed $value) use (&$store): bool { $store[$key] = $value; return true; });
		$caches = $this->createMock(ICacheFactory::class);
		$caches->method('isAvailable')->willReturn(true);
		$caches->method('createDistributed')->willReturn($cache);
		$service = new EventLinkRequestService(new EventWaveRepository($this->createMock(IDBConnection::class)), $this->createMock(IJobList::class), $this->createMock(ICrypto::class), $caches);

		self::assertTrue($service->admit(7, 'anna@example.org'));
		self::assertFalse($service->admit(7, 'anna@example.org'));
		self::assertTrue($service->admit(8, 'anna@example.org'));
		for ($i = 2; $i <= EventLinkRequestService::GALLERY_LIMIT; $i++) self::assertTrue($service->admit(7, "guest$i@example.org"));
		self::assertFalse($service->admit(7, 'one-too-many@example.org'));
	}
}
