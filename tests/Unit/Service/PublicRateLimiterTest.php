<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\PublicRateLimiter;
use OCP\IRequest;
use OCP\Security\RateLimiting\ILimiter;
use PHPUnit\Framework\TestCase;

final class PublicRateLimiterTest extends TestCase {
	public function testCountsPerLinkAndAddressWithSeparateBudgets(): void {
		$calls = [];
		$limiter = $this->createMock(ILimiter::class);
		$limiter->method('registerAnonRequest')->willReturnCallback(function (string $identifier, int $limit, int $period, string $ip) use (&$calls): void {
			$calls[] = [$identifier, $limit, $period, $ip];
		});
		$request = $this->createMock(IRequest::class);
		$request->method('getRemoteAddress')->willReturn('203.0.113.7');
		$limits = new PublicRateLimiter($limiter, $request);

		$limits->galleryPage('linkA');
		$limits->galleryPage('linkB');
		$limits->previewRender('linkA');

		self::assertNotSame($calls[0][0], $calls[1][0], 'Guests of different links behind one address must not share a budget');
		self::assertNotSame($calls[0][0], $calls[2][0], 'Pages and renders have separate budgets');
		self::assertStringNotContainsString('linkA', $calls[0][0], 'The share token is never used verbatim as a cache key');
		self::assertSame([PublicRateLimiter::GALLERY_PAGES_PER_HOUR, 3600, '203.0.113.7'], array_slice($calls[0], 1));
		self::assertSame(PublicRateLimiter::PREVIEW_RENDERS_PER_HOUR, $calls[2][1]);
	}
}
