<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\CleanupSteps;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

final class CleanupStepsTest extends TestCase {
	public function testOnlyTheBoundedBatchControlsRemainingWork(): void {
		$steps = new CleanupSteps(new NullLogger());
		foreach ([[1000, 0, 1], [1000, 1, 1], [999, 1, 0], [999, 0, 0]] as [$batch, $legacy, $remaining]) {
			self::assertSame(['previews' => $batch + $legacy, 'remaining' => $remaining],
				$steps->previews(1000, static fn (int $limit): int => min($limit, $batch), static fn (): int => $legacy));
		}
		$steps->finish();
	}

	public function testFailureDoesNotPreventLegacyOrLaterCleanup(): void {
		$steps = new CleanupSteps(new NullLogger());
		$result = $steps->previews(1000, static fn () => throw new \RuntimeException('Batch failed'), static fn (): int => 2);
		self::assertSame(['previews' => 2, 'remaining' => 0], $result);
		self::assertSame(7, $steps(static fn (): int => 7));
		$this->expectExceptionMessage('Batch failed');
		$steps->finish();
	}
}
