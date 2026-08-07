<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\BackgroundJob;

use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Db\GalleryMapper;
use OCA\ProofingGallery\Service\GalleryListProjectionService;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\IJobList;
use OCP\BackgroundJob\QueuedJob;
use OCP\IConfig;

final class BackfillGalleryListProjectionJob extends QueuedJob {
	public const STATE_CONFIG_KEY = 'galleryListProjectionV1State';
	private const BATCH_SIZE = 500;

	public function __construct(
		ITimeFactory $time,
		private GalleryMapper $galleries,
		private GalleryListProjectionService $projection,
		private IJobList $jobs,
		private IConfig $config,
	) {
		parent::__construct($time);
		$this->setAllowParallelRuns(false);
	}

	/** @param mixed $argument */
	protected function run($argument): void {
		$afterId = max(0, (int)($argument['afterId'] ?? 0));
		if ($afterId === 0 && $this->config->getAppValue(Application::APP_ID, self::STATE_CONFIG_KEY, '') === 'complete') return;
		if ($afterId === 0) $this->config->setAppValue(Application::APP_ID, self::STATE_CONFIG_KEY, 'running');

		$rows = $this->galleries->findLifecycleProjectionBatch($afterId, self::BATCH_SIZE);
		foreach ($rows as $gallery) {
			$this->projection->project($gallery);
			$this->galleries->updateListProjection($gallery);
		}
		if (count($rows) === self::BATCH_SIZE) {
			$last = end($rows);
			$this->jobs->add(self::class, ['afterId' => (int)$last->getId()]);
			return;
		}
		$this->config->setAppValue(Application::APP_ID, self::STATE_CONFIG_KEY, 'complete');
	}
}
