<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Domain;

/**
 * A Live Push credential travels as one bearer token, "<username>.<secret>".
 *
 * HTTP Basic cannot be used on the Nextcloud origin: for every request without
 * a session, Nextcloud core treats Basic credentials as an account login and
 * rejects the request before the app runs. Core ignores bearer tokens it does
 * not know, so the app can authenticate them itself.
 */
final class LivePushToken {
	private const USERNAME = '/^pg-g[1-9][0-9]*-[a-z0-9]{12}$/';
	private const SECRET = '/^[A-Za-z0-9]{48}$/';

	private function __construct(
		public readonly string $username,
		public readonly string $secret,
	) {
	}

	public static function format(string $username, string $secret): string {
		return $username . '.' . $secret;
	}

	/** @throws \UnexpectedValueException when the header carries no well-formed Live Push token */
	public static function fromAuthorizationHeader(string $authorization): self {
		if (preg_match('/^Bearer[ \t]+(\S+)[ \t]*$/i', $authorization, $match) !== 1) {
			throw new \UnexpectedValueException('Invalid Live Push credentials');
		}
		$parts = explode('.', $match[1]);
		if (count($parts) !== 2 || preg_match(self::USERNAME, $parts[0]) !== 1 || preg_match(self::SECRET, $parts[1]) !== 1) {
			throw new \UnexpectedValueException('Invalid Live Push credentials');
		}
		return new self($parts[0], $parts[1]);
	}
}
