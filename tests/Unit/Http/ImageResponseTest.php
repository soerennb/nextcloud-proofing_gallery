<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Http;

use OCA\ProofingGallery\Http\ImageResponse;
use PHPUnit\Framework\TestCase;

final class ImageResponseTest extends TestCase {
	private const LONG = 'private, max-age=86400, immutable';

	public function testCachesAPreviewNamingTheCurrentVersionForGood(): void {
		self::assertSame(self::LONG, ImageResponse::versionedCache('5f2a', '5f2a', self::LONG));
	}

	public function testRevalidatesOldMissingAndPlaceholderVersions(): void {
		self::assertSame('private, no-cache', ImageResponse::versionedCache('old', '5f2a', self::LONG));
		self::assertSame('private, no-cache', ImageResponse::versionedCache('', '5f2a', self::LONG));
		self::assertSame('private, no-cache', ImageResponse::versionedCache('current', '5f2a', self::LONG));
		self::assertSame('private, no-cache', ImageResponse::versionedCache('', '', self::LONG));
	}

}
