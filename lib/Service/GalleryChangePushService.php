<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\AppInfo\Application;
use OCP\App\IAppManager;
use OCP\IUserManager;
use Psr\Container\ContainerInterface;
use Psr\Log\LoggerInterface;

/** Optional, recipient-specific invalidations; all data is fetched through normal authorization. */
class GalleryChangePushService {
	public const EVENT = 'proofing_gallery:changed';

	public function __construct(private IAppManager $apps, private IUserManager $users, private ContainerInterface $container, private LoggerInterface $logger) {
	}

	public function publish(int $galleryId, string $recipientUid, string $kind): void {
		if ($galleryId <= 0 || $recipientUid === '' || !in_array($kind, ['comments', 'read'], true)) return;
		try {
			$user = $this->users->get($recipientUid);
			if ($user === null || !$this->apps->isEnabledForUser('notify_push', $user)) return;
			$queueType = 'OCA\\NotifyPush\\Queue\\IQueue';
			$queue = $this->container->get($queueType);
			if (!is_object($queue) || !method_exists($queue, 'push')) return;
			$queue->push('notify_custom', ['user' => $recipientUid, 'message' => self::EVENT, 'body' => ['galleryId' => $galleryId, 'kind' => $kind]]);
		} catch (\Throwable $exception) {
			$this->logger->debug('Proofing Gallery refresh push unavailable', ['app' => Application::APP_ID, 'exception' => $exception]);
		}
	}
}
