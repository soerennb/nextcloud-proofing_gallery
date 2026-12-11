<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Db\DesignAsset;
use OCA\ProofingGallery\Service\WatermarkPreviewService;
use PHPUnit\Framework\TestCase;

final class WatermarkPreviewServiceTest extends TestCase {
	public function testWatermarkImageIdentityComesFromImmutableAssetMetadata(): void {
		$method = new \ReflectionMethod(WatermarkPreviewService::class, 'imageIdentity');

		$first = $this->asset('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 1200);
		$replacement = $this->asset('BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB', 1200);

		// The identity is derived without reading the stored image, and a new upload changes it.
		self::assertSame('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA.png:1200', $method->invoke(null, $first));
		self::assertNotSame($method->invoke(null, $first), $method->invoke(null, $replacement));
	}

	private function asset(string $publicId, int $size): DesignAsset {
		$asset = new DesignAsset();
		$asset->setPublicId($publicId);
		$asset->setStorageKey($publicId . '.png');
		$asset->setSize($size);
		return $asset;
	}
}
