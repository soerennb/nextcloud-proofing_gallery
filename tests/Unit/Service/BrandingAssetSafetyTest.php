<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\BrandingAssetService;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class BrandingAssetSafetyTest extends TestCase {
	/** @return iterable<string, array{string, bool}> */
	public static function logos(): iterable {
		yield 'plain logo' => ['<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1v1z"/></svg>', true];
		yield 'script' => ['<svg><script>alert(1)</script></svg>', false];
		yield 'script behind a prefix' => ['<s:svg xmlns:s="http://www.w3.org/2000/svg"/><svg xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(1)</s:script></svg>', false];
		yield 'foreign object behind a prefix' => ['<svg xmlns:s="http://www.w3.org/2000/svg"><s:foreignObject/></svg>', false];
		yield 'other encoding' => [mb_convert_encoding('<svg><script>alert(1)</script></svg>', 'UTF-16LE', 'UTF-8') . "\xff<svg", false];
	}

	#[DataProvider('logos')]
	public function testOnlyInertSvgLogosAreAccepted(string $content, bool $accepted): void {
		$class = new \ReflectionClass(BrandingAssetService::class);
		self::assertSame($accepted, $class->getMethod('safeSvg')->invoke($class->newInstanceWithoutConstructor(), $content));
	}
}
