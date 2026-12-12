<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Domain;

/**
 * The studio's public contact: an email address or a web address that clients may use when a link
 * no longer works. Empty means the pages only name the studio.
 */
final class StudioContact {
	public static function normalize(mixed $value): string {
		$contact = trim((string)$value);
		if ($contact === '') return '';
		if (mb_strlen($contact) > 200) throw new \InvalidArgumentException('Studio contact is too long');
		if (self::href($contact) === null) throw new \InvalidArgumentException('Studio contact must be an email address or a web address starting with https://');
		return $contact;
	}

	/** The link target for a stored contact, or null when it is empty or invalid. */
	public static function href(string $contact): ?string {
		if ($contact === '') return null;
		if (filter_var($contact, FILTER_VALIDATE_EMAIL) !== false) return 'mailto:' . $contact;
		if (filter_var($contact, FILTER_VALIDATE_URL) !== false && preg_match('~^https?://~i', $contact) === 1) return $contact;
		return null;
	}
}
