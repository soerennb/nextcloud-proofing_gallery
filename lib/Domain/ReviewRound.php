<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Domain;

final class ReviewRound {
	public const OPEN = ['awaiting_feedback', 'changes_requested'];

	public static function submittedLate(?string $deadline, ?int $submittedAt): bool {
		return $deadline !== null && $submittedAt !== null && gmdate('Y-m-d', $submittedAt) > $deadline;
	}
}
