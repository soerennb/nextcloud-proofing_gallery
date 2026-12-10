<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Domain;

use OCA\ProofingGallery\Domain\LivePushToken;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class LivePushTokenTest extends TestCase {
	private const USERNAME = 'pg-g42-abcdefghij12';
	private const SECRET = 'Example0Secret0For0Tests0Only0000000000000000000';

	public function testFormattedTokenRoundTripsThroughTheBearerHeader(): void {
		$token = LivePushToken::fromAuthorizationHeader('Bearer ' . LivePushToken::format(self::USERNAME, self::SECRET));

		self::assertSame(self::USERNAME, $token->username);
		self::assertSame(self::SECRET, $token->secret);
	}

	public function testSchemeIsCaseInsensitive(): void {
		self::assertSame(self::USERNAME, LivePushToken::fromAuthorizationHeader('bearer ' . self::USERNAME . '.' . self::SECRET)->username);
	}

	/** @return array<string, array{string}> */
	public static function rejectedHeaders(): array {
		$token = self::USERNAME . '.' . self::SECRET;
		return [
			'missing header' => [''],
			'http basic' => ['Basic ' . base64_encode(self::USERNAME . ':' . self::SECRET)],
			'scheme without token' => ['Bearer '],
			'nextcloud app password' => ['Bearer ' . self::SECRET],
			'second token' => ['Bearer ' . $token . ' ' . $token],
			'extra segment' => ['Bearer ' . $token . '.x'],
			'foreign username' => ['Bearer admin.' . self::SECRET],
			'short secret' => ['Bearer ' . self::USERNAME . '.' . substr(self::SECRET, 1)],
			'secret with symbols' => ['Bearer ' . self::USERNAME . '.' . substr(self::SECRET, 1) . '/'],
		];
	}

	#[DataProvider('rejectedHeaders')]
	public function testMalformedCredentialsAreRejectedBeforeAnyLookup(string $header): void {
		$this->expectException(\UnexpectedValueException::class);
		LivePushToken::fromAuthorizationHeader($header);
	}
}
