<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\OwnerCullReader;
use OCA\ProofingGallery\Dto\PublicShareContext;

/**
 * The photographer's culling decides what a public link may reveal: a link's
 * minimum owner rating and, when the gallery hides them, rejected photos are a
 * visibility boundary for listings, previews, streams, downloads and feedback.
 */
final class PublicMediaVisibility {
	/** @var array<string, array<int, array{rating: int, pick: string}>> */
	private array $states = [];

	public function __construct(private OwnerCullReader $culls) {
	}

	public static function minimumRating(PublicShareContext $context): int {
		return max(0, min(5, $context->link->getMinOwnerRating()));
	}

	public static function excludesRejected(PublicShareContext $context): bool {
		return $context->settings->security->hideRejectedInPresentation;
	}

	public static function active(PublicShareContext $context): bool {
		return self::minimumRating($context) > 0 || self::excludesRejected($context);
	}

	/**
	 * Loads the culling state of many files with one query, so later checks stay in memory.
	 *
	 * @param list<int> $fileIds
	 */
	public function prime(PublicShareContext $context, array $fileIds): void {
		if (!self::active($context)) return;
		$owner = $context->gallery->getOwnerUid();
		$known = $this->states[$owner] ?? [];
		$missing = array_values(array_filter(array_unique(array_map('intval', $fileIds)), static fn (int $id): bool => !isset($known[$id])));
		if ($missing === []) return;
		foreach ($missing as $id) $known[$id] = ['rating' => 0, 'pick' => 'none'];
		foreach ($this->culls->findMany($owner, $missing) as $cull) {
			$known[$cull->getFileId()] = ['rating' => $cull->getRating(), 'pick' => $cull->getPickState()];
		}
		$this->states[$owner] = $known;
	}

	public function allows(PublicShareContext $context, int $fileId): bool {
		if (!self::active($context)) return true;
		$this->prime($context, [$fileId]);
		$state = $this->states[$context->gallery->getOwnerUid()][$fileId];
		if ($state['rating'] < self::minimumRating($context)) return false;
		return !(self::excludesRejected($context) && $state['pick'] === 'reject');
	}

	/**
	 * @param list<int> $fileIds
	 * @return list<int>
	 */
	public function filter(PublicShareContext $context, array $fileIds): array {
		if (!self::active($context)) return $fileIds;
		$this->prime($context, $fileIds);
		return array_values(array_filter($fileIds, fn (int $id): bool => $this->allows($context, $id)));
	}
}
