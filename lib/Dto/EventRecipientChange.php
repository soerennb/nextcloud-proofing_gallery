<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Dto;

use OCA\ProofingGallery\Db\PublicLink;

/** Changes to an existing recipient, including the folder roles that must survive a rotation. */
final readonly class EventRecipientChange {
	/**
	 * @param list<string> $allowedRoots
	 * @param list<string> $groupRoots
	 */
	public function __construct(
		public int $linkId,
		public string $name,
		public array $allowedRoots,
		public string $privateRoot,
		public array $groupRoots,
		public ?string $locale,
		public ?string $password,
		public bool $recoverMissingShare = false,
		public ?string $expiresAt = null,
	) {
		if ($recoverMissingShare && ($password === null || $expiresAt === null)) {
			throw new \InvalidArgumentException('Choose a replacement password or no password, and an expiry or no expiry');
		}
	}

	public function configuration(PublicLink $link, ?string $currentExpiry): PublicLinkConfiguration {
		return PublicLinkConfiguration::fromArray([
			'name' => $this->name, 'policy' => json_decode($link->getPolicy(), true, flags: JSON_THROW_ON_ERROR),
			'startPath' => '', 'allowedRoots' => $this->allowedRoots, 'viewMode' => 'folder', 'groupDepth' => $link->getGroupDepth(),
			'minOwnerRating' => $link->getMinOwnerRating(), 'publicLocale' => $this->locale, 'password' => $this->password,
			'expiresAt' => $this->recoverMissingShare ? $this->expiresAt : $currentExpiry,
			'reviewEnabled' => $link->getReviewEnabled(), 'reviewDueDate' => $link->getReviewDueDate(),
			'reviewSelectionMinimum' => $link->getReviewSelectionMin(), 'reviewSelectionMaximum' => $link->getReviewSelectionMax(),
		]);
	}
}
