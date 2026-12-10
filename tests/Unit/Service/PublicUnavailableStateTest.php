<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Dto\GallerySettings;
use OCA\ProofingGallery\Service\PublicUnavailableState;
use PHPUnit\Framework\TestCase;

final class PublicUnavailableStateTest extends TestCase {
	public function testArchivedGalleryKeepsItsTitleAndLanguage(): void {
		$state = $this->state('archived', null, 'active', ['publicLocale' => 'de', 'presentation' => ['instanceStudioName' => 'Studio Nord', 'accentColor' => '#336699']]);
		self::assertSame('archived', $state['reason']);
		self::assertSame('Hochzeit Lena', $state['title']);
		self::assertSame('de', $state['language']);
		self::assertSame('Studio Nord', $state['studioName']);
		self::assertSame('#336699', $state['accent']);
	}

	public function testWithdrawnLinkRevealsNoGalleryTitle(): void {
		$state = $this->state('published', null, 'revoked', []);
		self::assertSame('withdrawn', $state['reason']);
		self::assertNull($state['title']);
	}

	public function testVanishedShareEndsAnActiveLinkWithoutItsTitle(): void {
		$state = PublicUnavailableState::shareGone($this->state('published', null, 'active', []));
		self::assertSame('ended', $state['reason']);
		self::assertNull($state['title']);
		self::assertSame('archived', PublicUnavailableState::shareGone($this->state('archived', null, 'active', []))['reason']);
		self::assertSame('withdrawn', PublicUnavailableState::shareGone($this->state('published', null, 'revoked', []))['reason']);
	}

	public function testUnreadableSettingsFallBackToNeutralCopy(): void {
		$gallery = new Gallery();
		$gallery->setTitle('Private');
		$gallery->setSettings('{broken');
		$state = PublicUnavailableState::describe(new PublicLink(), $gallery);
		self::assertSame('unavailable', $state['reason']);
		self::assertNull($state['title']);
	}

	/** @param array<string, mixed> $settings
	 * @return array<string, mixed> */
	private function state(string $galleryStatus, ?int $archivedAt, string $linkStatus, array $settings): array {
		$link = new PublicLink();
		$link->setGalleryId(7);
		$link->setStatus($linkStatus);
		$gallery = new Gallery();
		$gallery->setTitle('Hochzeit Lena');
		$gallery->setStatus($galleryStatus);
		$gallery->setArchivedAt($galleryStatus === 'archived' ? 1700000000 : $archivedAt);
		$gallery->setSettings(json_encode(GallerySettings::merge(GallerySettings::defaults(), $settings)->jsonSerialize(), JSON_THROW_ON_ERROR));
		return PublicUnavailableState::describe($link, $gallery);
	}
}
