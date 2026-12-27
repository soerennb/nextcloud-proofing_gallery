<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\BackgroundJob\BackfillGalleryListProjectionJob;
use OCA\ProofingGallery\BackgroundJob\BackfillMediaSortJob;
use OCA\ProofingGallery\BackgroundJob\PurgeGuestsJob;
use OCA\ProofingGallery\RepairStep\ScheduleProjectionBackfills;
use OCA\ProofingGallery\Service\BackgroundJobRecovery;
use OCA\ProofingGallery\Service\BackgroundMaintenanceHealthService;
use OCA\ProofingGallery\Service\ProjectionBackfillState;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\IConfig;
use OCP\IRequest;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class BackgroundJobRecoveryTest extends TestCase {
	/** @var list<array{string, mixed}> */
	private array $added = [];

	/** @param list<string> $registered @param array<string, string> $config */
	private function recover(array $registered, array $config = [], string $script = '/var/www/html/cron.php'): void {
		$request = $this->createMock(IRequest::class);
		$request->method('getScriptName')->willReturn($script);
		$jobs = $this->createMock(IJobList::class);
		$jobs->method('countByClass')->willReturn(array_map(static fn (string $class): array => ['class' => $class, 'count' => 1], $registered));
		$jobs->method('add')->willReturnCallback(function (string $job, mixed $argument = null): void {
			$this->added[] = [$job, $argument];
		});
		$appConfig = $this->createMock(IConfig::class);
		$appConfig->method('getAppValue')->willReturnCallback(static fn (string $app, string $key, string $default): string => $config[$key] ?? $default);
		$state = new ProjectionBackfillState($appConfig, $this->createMock(ITimeFactory::class));
		(new BackgroundJobRecovery($request, $jobs, $state, $this->createMock(LoggerInterface::class)))->recoverOnCron();
	}

	public function testRestoresEveryJobAfterAllWereDropped(): void {
		$this->recover([]);
		self::assertSame(
			[...BackgroundMaintenanceHealthService::PERIODIC_JOBS, ...array_keys(ScheduleProjectionBackfills::BACKFILLS)],
			array_column($this->added, 0),
		);
	}

	public function testRestoresOnlyWhatIsMissingAndResumesAtTheCursor(): void {
		$registered = array_values(array_diff(BackgroundMaintenanceHealthService::PERIODIC_JOBS, [PurgeGuestsJob::class]));
		$this->recover([...$registered, BackfillMediaSortJob::class], [
			'mediaCountsProjectionV1State' => 'complete',
			'lifecycleProjectionV1Complete' => '1',
			'galleryListProjectionV1State' => 'pending',
			'galleryListProjectionV1Cursor' => '500',
		]);
		self::assertSame([[PurgeGuestsJob::class, null], [BackfillGalleryListProjectionJob::class, ['afterId' => 500]]], $this->added);
	}

	public function testLeavesRunningBackfillsAlone(): void {
		$this->recover(BackgroundMaintenanceHealthService::PERIODIC_JOBS, [
			'mediaCountsProjectionV1State' => 'running',
			'mediaSortProjectionV1State' => 'running',
			'lifecycleProjectionV1Complete' => 'running',
			'galleryListProjectionV1State' => 'error',
		]);
		self::assertSame([], $this->added);
	}

	public function testDoesNothingOutsideCron(): void {
		$this->recover([], [], '/index.php');
		self::assertSame([], $this->added);
	}
}
