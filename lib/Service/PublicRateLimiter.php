<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCP\IRequest;
use OCP\Security\RateLimiting\ILimiter;
use OCP\Security\RateLimiting\IRateLimitExceededException;

/**
 * Anonymous limits for the expensive public work: gallery pages and previews that have to be
 * rendered. Cached previews are never counted, so a large gallery can be browsed freely once
 * its previews exist. Counting per share link and address keeps guests of different links
 * apart even when they share one public address (event venue, mobile carrier NAT); guests of
 * one link behind one address share a generous budget. Nextcloud's
 * `ratelimit.protection.enabled` switch applies.
 */
final class PublicRateLimiter {
	public const PERIOD_SECONDS = 3600;
	/** About one page every 1.2 s for an hour, per link and address. */
	public const GALLERY_PAGES_PER_HOUR = 3000;
	/** Uncached preview renders per link and address; cache hits are free. */
	public const PREVIEW_RENDERS_PER_HOUR = 3000;

	public function __construct(private ILimiter $limiter, private IRequest $request) {
	}

	/** @throws IRateLimitExceededException */
	public function galleryPage(string $shareToken): void {
		$this->register('gallery-page', $shareToken, self::GALLERY_PAGES_PER_HOUR);
	}

	/** @throws IRateLimitExceededException */
	public function previewRender(string $shareToken): void {
		$this->register('preview-render', $shareToken, self::PREVIEW_RENDERS_PER_HOUR);
	}

	private function register(string $action, string $shareToken, int $limit): void {
		$this->limiter->registerAnonRequest(
			'proofing_gallery::' . $action . '::' . hash('sha256', $shareToken),
			$limit,
			self::PERIOD_SECONDS,
			$this->request->getRemoteAddress(),
		);
	}
}
