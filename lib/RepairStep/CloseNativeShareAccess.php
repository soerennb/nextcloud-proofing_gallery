<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\RepairStep;

use OCA\ProofingGallery\Service\NativeShareAccess;
use OCP\Migration\IOutput;
use OCP\Migration\IRepairStep;

/** Links published before 0.16.2 still grant native read access. */
final class CloseNativeShareAccess implements IRepairStep {
	public function __construct(private NativeShareAccess $access) {
	}

	public function getName(): string {
		return 'Close native Nextcloud access to Proofing Gallery links';
	}

	public function run(IOutput $output): void {
		$closed = $this->access->close();
		if ($closed > 0) $output->info(sprintf('Closed native access to %d gallery links', $closed));
	}
}
