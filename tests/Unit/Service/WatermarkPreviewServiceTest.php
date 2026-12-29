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

	/** @return iterable<string, array{string, bool, bool}> position, expected on the left, expected at the top */
	public static function corners(): iterable {
		yield 'top left' => ['top-left', true, true];
		yield 'bottom right' => ['bottom-right', false, false];
		yield 'top right' => ['top-right', false, true];
	}

	#[\PHPUnit\Framework\Attributes\DataProvider('corners')]
	public function testTextWatermarkKeepsItsPositionWithoutTheServerFont(string $position, bool $left, bool $top): void {
		$marked = $this->marked($position);
		self::assertNotSame([], $marked);
		foreach ($marked as [$x, $y]) {
			self::assertSame($left, $x < 200, "x=$x");
			self::assertSame($top, $y < 150, "y=$y");
		}
	}

	public function testTiledTextWatermarkCoversTheImageWithoutTheServerFont(): void {
		$marked = $this->marked('tile');
		foreach ([[true, true], [false, true], [true, false], [false, false]] as [$left, $top]) {
			self::assertNotSame([], array_filter($marked, static fn (array $point): bool => ($point[0] < 200) === $left && ($point[1] < 150) === $top));
		}
	}

	/** @return list<array{int, int}> pixels changed by the watermark on a 400 × 300 image */
	private function marked(string $position): array {
		$image = imagecreatetruecolor(400, 300);
		$service = (new \ReflectionClass(WatermarkPreviewService::class))->newInstanceWithoutConstructor();
		(new \ReflectionMethod($service, 'applyText'))->invoke($service, $image, 'PROOF', 24, $position, 0);
		$marked = [];
		for ($y = 0; $y < 300; $y++) for ($x = 0; $x < 400; $x++) if (imagecolorat($image, $x, $y) !== 0) $marked[] = [$x, $y];
		return $marked;
	}

	private function asset(string $publicId, int $size): DesignAsset {
		$asset = new DesignAsset();
		$asset->setPublicId($publicId);
		$asset->setStorageKey($publicId . '.png');
		$asset->setSize($size);
		return $asset;
	}
}
