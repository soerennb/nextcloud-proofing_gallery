<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\RepairStep\ScheduleProjectionBackfills;
use OCP\BackgroundJob\IJobList;
use OCP\IRequest;
use Psr\Log\LoggerInterface;

/**
 * Restores background jobs that Nextcloud dropped. A cron process that started
 * before the app was enabled cannot load its classes and deletes the jobs it
 * finds, so they are registered again when the next cron process starts.
 */
final class BackgroundJobRecovery {
	public function __construct(
		private IRequest $request,
		private IJobList $jobs,
		private ProjectionBackfillState $backfills,
		private LoggerInterface $logger,
	) {
	}

	public function recoverOnCron(): void {
		if (basename($this->request->getScriptName()) !== 'cron.php') return;
		try {
			$restored = $this->restoreMissing();
			if ($restored !== []) $this->logger->warning('Restored missing Proofing Gallery background jobs.', ['jobs' => $restored]);
		} catch (\Throwable $error) {
			$this->logger->error('Proofing Gallery background jobs could not be checked.', ['exception' => $error]);
		}
	}

	/** @return list<class-string> */
	private function restoreMissing(): array {
		$registered = [];
		foreach ($this->jobs->countByClass() as $row) $registered[ltrim((string)$row['class'], '\\')] = true;

		$restored = [];
		foreach (BackgroundMaintenanceHealthService::PERIODIC_JOBS as $job) {
			if (isset($registered[$job])) continue;
			$this->jobs->add($job);
			$restored[] = $job;
		}
		foreach (ScheduleProjectionBackfills::BACKFILLS as $job => $projection) {
			// A running backfill has left the job list and schedules its own continuation.
			if (isset($registered[$job]) || $this->backfills->status($projection) !== 'pending') continue;
			$this->jobs->add($job, ['afterId' => $this->backfills->cursor($projection)]);
			$restored[] = $job;
		}
		return $restored;
	}
}
