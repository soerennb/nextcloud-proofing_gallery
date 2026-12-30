<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Domain;

use OCA\ProofingGallery\Domain\ReviewRound;
use PHPUnit\Framework\TestCase;

final class ReviewRoundTest extends TestCase {
	public function testDeadlineIncludesTheWholeUtcDay(): void {
		$midnight = gmmktime(0, 0, 0, 1, 1, 2027);
		self::assertFalse(ReviewRound::submittedLate('2026-12-31', $midnight - 1));
		self::assertTrue(ReviewRound::submittedLate('2026-12-31', $midnight));
		self::assertFalse(ReviewRound::submittedLate(null, $midnight));
		self::assertFalse(ReviewRound::submittedLate('2026-12-31', null));
	}
}
