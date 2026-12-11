<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

/** The gallery's source folder may not be moved to the trash; $reason names why. */
final class SourceFolderUnavailable extends \RuntimeException {
	public function __construct(public readonly string $reason, public readonly ?string $path = null) {
		parent::__construct('Source folder cannot be deleted: ' . $reason);
	}
}
