<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Domain;

use OCA\ProofingGallery\Domain\StudioContact;
use PHPUnit\Framework\TestCase;

final class StudioContactTest extends TestCase {
	public function testEmailAndWebAddressesBecomeLinks(): void {
		self::assertSame('mailto:hello@studio.example', StudioContact::href('hello@studio.example'));
		self::assertSame('https://studio.example/contact', StudioContact::href('https://studio.example/contact'));
		self::assertNull(StudioContact::href(''));
	}

	public function testOnlyEmailAndHttpAddressesAreAccepted(): void {
		self::assertSame('', StudioContact::normalize('  '));
		self::assertSame('hello@studio.example', StudioContact::normalize(' hello@studio.example '));
		foreach (['javascript:alert(1)', 'ftp://studio.example', 'studio.example', 'call me'] as $invalid) {
			try {
				StudioContact::normalize($invalid);
				self::fail('Accepted ' . $invalid);
			} catch (\InvalidArgumentException) {
				self::assertNull(StudioContact::href($invalid));
			}
		}
	}

	public function testOverlongContactIsRejected(): void {
		$this->expectException(\InvalidArgumentException::class);
		StudioContact::normalize('https://studio.example/' . str_repeat('a', 200));
	}
}
