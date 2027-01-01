<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Http;

use OCP\AppFramework\Http;
use OCP\AppFramework\Http\ICallbackResponse;
use OCP\AppFramework\Http\IOutput;
use OCP\AppFramework\Http\Response;

/**
 * Names a local file for the web server to send. The web server supplies the
 * length, validators and byte ranges, so none of them may be set here.
 */
final class OffloadedFileResponse extends Response implements ICallbackResponse {
	public function __construct(string $header, string $path, string $mimeType, string $cacheControl, ?string $filename = null) {
		$headers = [
			$header => $path,
			'Content-Type' => $mimeType,
			'Cache-Control' => $cacheControl,
		];
		if ($filename !== null) $headers['Content-Disposition'] = RangedStreamResponse::attachment($filename);
		parent::__construct(Http::STATUS_OK, $headers);
	}

	/** Without a callback Nextcloud would announce an empty body with Content-Length: 0. */
	public function callback(IOutput $output): void {
	}
}
