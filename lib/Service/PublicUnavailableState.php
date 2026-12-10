<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Db\GalleryMapper;
use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Db\PublicLinkMapper;
use OCA\ProofingGallery\Domain\GalleryStatus;
use OCA\ProofingGallery\Dto\GallerySettings;

/**
 * Explains why a managed gallery link cannot be shown, in the gallery's language and colours.
 * Only an archived gallery reveals its title; withdrawn or paused links reveal nothing beyond the studio name.
 */
final class PublicUnavailableState {
	public function __construct(private PublicLinkMapper $links, private GalleryMapper $galleries) {}

	/** @return array{reason: 'archived'|'withdrawn'|'unavailable', title: ?string, studioName: string, accent: string, theme: string, language: ?string} */
	public function forToken(string $token): array {
		try {
			$link = $this->links->findByToken($token);
			return self::describe($link, $this->galleries->find($link->getGalleryId()));
		} catch (\Throwable) {
			return self::NEUTRAL;
		}
	}

	private const NEUTRAL = ['reason' => 'unavailable', 'title' => null, 'studioName' => '', 'accent' => '#E85D4A', 'theme' => 'auto', 'language' => null];

	/** @return array{reason: 'archived'|'withdrawn'|'unavailable', title: ?string, studioName: string, accent: string, theme: string, language: ?string} */
	public static function describe(PublicLink $link, Gallery $gallery): array {
		$state = self::NEUTRAL;
		try {
			$settings = GallerySettings::fromArray(json_decode($gallery->getSettings(), true, flags: JSON_THROW_ON_ERROR));
		} catch (\Throwable) {
			return $state;
		}
		$presentation = $settings->presentation;
		$state['studioName'] = $presentation->instanceStudioName;
		$state['accent'] = preg_match('/^#[0-9a-f]{6}$/i', $presentation->accentColor) === 1 ? $presentation->accentColor : $state['accent'];
		$state['theme'] = $presentation->theme;
		$state['language'] = $link->getPublicLocale() ?? ($settings->publicLocale === 'auto' ? null : $settings->publicLocale);
		if ($gallery->getArchivedAt() !== null || $gallery->getStatus() === GalleryStatus::Archived->value) {
			return ['reason' => 'archived', 'title' => $gallery->getTitle()] + $state;
		}
		if ($link->getStatus() !== 'active' || $link->getRevokedAt() !== null || $gallery->getStatus() !== GalleryStatus::Published->value) {
			return ['reason' => 'withdrawn'] + $state;
		}
		return $state;
	}
}
