<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use Psr\Log\LoggerInterface;

/** Run independent housekeeping steps and report the first failure after all have run. */
final class CleanupSteps {
	private ?\Throwable $failure = null;

	public function __construct(private LoggerInterface $logger) {
	}

	/** @param callable():int $run */
	public function __invoke(callable $run): int {
		try {
			return $run();
		} catch (\Throwable $exception) {
			$this->logger->error('A gallery cleanup step failed', ['exception' => $exception]);
			$this->failure ??= $exception;
			return 0;
		}
	}

	/**
	 * @param callable(int):int $batch
	 * @param callable():int $legacy
	 * @return array{previews:int,remaining:int}
	 */
	public function previews(int $limit, callable $batch, callable $legacy): array {
		$removed = $this(fn (): int => $batch($limit));
		return ['previews' => $removed + $this($legacy), 'remaining' => (int)($removed === $limit)];
	}

	public function finish(): void {
		if ($this->failure !== null) throw $this->failure;
	}
}
