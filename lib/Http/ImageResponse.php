<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Http;

use OCP\AppFramework\Http;
use OCP\AppFramework\Http\DataDisplayResponse;

/**
 * Image responses that browsers can revalidate. Nextcloud's NotModifiedMiddleware answers
 * 304 only for an ETag set through Response::setETag(); a raw ETag header never matches.
 */
final class ImageResponse {
	/** @param array<string, string> $headers */
	public static function create(string $content, string $mimeType, string $cacheControl, string $etag, array $headers = []): DataDisplayResponse {
		$response = new DataDisplayResponse($content, Http::STATUS_OK, [
			'Content-Type' => $mimeType,
			'Cache-Control' => $cacheControl,
		] + $headers);
		$response->setETag($etag);
		return $response;
	}

	/**
	 * Preview URLs carry the source file's ETag as v. A URL naming the current version can be cached
	 * for good, because a replaced file gets a new URL; an old, missing or placeholder version must
	 * revalidate, so a returning visitor with a stale URL still receives the current image.
	 */
	public static function versionedCache(string $requested, string $current, string $whenCurrent): string {
		return $requested !== '' && $current !== '' && hash_equals($current, $requested) ? $whenCurrent : 'private, no-cache';
	}
}
