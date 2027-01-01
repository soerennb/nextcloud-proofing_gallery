<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Http;

use OCP\AppFramework\Http\IOutput;
use OCP\AppFramework\Http\ZipResponse;
use OCP\IRequest;

/** A ZIP response that frees its gallery download slot when streaming ends. Nextcloud adds the archive extension to the name. */
final class SlotZipResponse extends ZipResponse {
	/** @param \Closure(): void $release */
	public function __construct(IRequest $request, string $name, private \Closure $release) {
		parent::__construct($request, $name);
	}

	/** @return void */
	public function callback(IOutput $output) {
		try {
			parent::callback($output);
		} finally {
			($this->release)();
		}
	}
}
