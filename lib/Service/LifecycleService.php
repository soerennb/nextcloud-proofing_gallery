<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\GalleryMapper;
use OCA\ProofingGallery\Db\LifecycleRepository;
use OCA\ProofingGallery\Db\VideoDerivativeRepository;
use OCA\ProofingGallery\Dto\GallerySettings;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\IAppData;
use Psr\Log\LoggerInterface;

final class LifecycleService {
	private const BATCH_SIZE = 1000;

	public function __construct(
		private LifecycleRepository $repository,
		private ITimeFactory $clock,
		private IAppData $appData,
		private PolicyService $policies,
		private CollectionAnchorReconciler $collectionAnchors,
		private PublicLinkAnchorReconciler $publicLinkAnchors,
		private VersionService $versions,
		private GalleryMapper $galleries,
		private PublicShareService $shares,
		private CapabilityPolicyService $capabilities,
		private NativeNotificationService $notifications,
		private ActivityService $activity,
		private VideoDerivativeRepository $videoDerivatives,
		private LifecycleScheduleService $lifecycleSchedule,
		private RetentionHandoffService $retention,
		private FolderService $folders,
		private PrivateGuestInboxService $privateInbox,
		private DerivativeCache $derivatives,
		private LoggerInterface $logger,
	) {
	}

	/** @return array<string, int> */
	public function cleanup(): array {
		$now = $this->clock->getTime();
		$failure = null;
		// Every step runs even if another one fails; automatic revoking must never wait for housekeeping.
		$step = function (callable $run) use (&$failure): int {
			try {
				return $run();
			} catch (\Throwable $exception) {
				$this->logger->error('A gallery cleanup step failed', ['exception' => $exception]);
				$failure ??= $exception;
				return 0;
			}
		};
		$automation = ['revoked' => 0, 'archived' => 0, 'processed' => 0];
		$step(function () use (&$automation, $now): int {
			$automation = $this->automateGalleries($now);
			return $automation['processed'];
		});
		['revoked' => $revoked, 'archived' => $archived, 'processed' => $lifecycleProcessed] = $automation;
		$suspended = $step(fn (): int => $this->suspendArchivedLinks());
		$days = fn (string $policy): int => $now - $this->policies->get($policy) * 86400;
		$events = $step(fn (): int => $this->repository->deleteOldRows('proofing_events', 'created_at', $days('eventRetentionDays'), self::BATCH_SIZE));
		$shareAudit = $step(fn (): int => $this->repository->deleteOldRows('proofing_share_audit', 'created_at', $days('shareAuditRetentionDays'), self::BATCH_SIZE));
		$notificationQueue = $step(fn (): int => $this->repository->deleteOldRowsWithStatuses('proofing_notify_queue', 'updated_at', ['sent', 'failed'], $days('notificationQueueRetentionDays'), self::BATCH_SIZE));
		$deadLetters = $step(fn (): int => $this->repository->deleteOldRowsWithStatuses('proofing_int_outbox', 'dead_at', ['dead'], $days('deadLetterRetentionDays'), self::BATCH_SIZE));
		$agentRequests = $step(fn (): int => $this->repository->deleteOldRows('proofing_agent_requests', 'expires_at', $now, self::BATCH_SIZE));
		$pinHandoffs = $step(fn (): int => $this->repository->deleteOldRows('proofing_pin_handoffs', 'expires_at', $now, self::BATCH_SIZE));
		$uploads = $step(fn (): int => $this->privateInbox->cleanup(self::BATCH_SIZE))
			+ $step(fn (): int => $this->cleanupUploads($now))
			+ $step(fn (): int => $this->cleanupOwnerUploads($now - $this->policies->get('pendingUploadRetentionHours') * 3600));
		$previews = $step(fn (): int => $this->derivatives->cleanup($days('previewRetentionDays'), self::BATCH_SIZE))
			+ $step(fn (): int => $this->derivatives->removeLegacyFolders());
		$video = $step(fn (): int => $this->cleanupVideoDerivatives($days('videoDerivativeRetentionDays')));
		$orphans = $step(fn (): int => $this->cleanupOrphanMetadata());
		$collectionAnchors = $step(fn (): int => $this->collectionAnchors->reconcile(false)['deleted']);
		$publicLinkAnchors = $step(fn (): int => $this->publicLinkAnchors->reconcile()['deleted']);
		$versions = $step(fn (): int => $this->versions->cleanupExpired(self::BATCH_SIZE));
		// The administrator still sees that something failed, but only after all steps ran.
		if ($failure !== null) throw $failure;
		$remaining = (int)($events === self::BATCH_SIZE
			|| $shareAudit === self::BATCH_SIZE
			|| $notificationQueue === self::BATCH_SIZE
			|| $deadLetters === self::BATCH_SIZE
			|| $agentRequests === self::BATCH_SIZE
			|| $pinHandoffs === self::BATCH_SIZE
			|| $uploads >= self::BATCH_SIZE
			|| $previews === self::BATCH_SIZE
			|| $video === self::BATCH_SIZE
			|| $versions === self::BATCH_SIZE
			|| $orphans >= self::BATCH_SIZE
			|| $lifecycleProcessed === 200);
		return compact('events', 'shareAudit', 'notificationQueue', 'deadLetters', 'agentRequests', 'pinHandoffs', 'uploads', 'previews', 'video', 'versions', 'orphans', 'collectionAnchors', 'publicLinkAnchors', 'suspended', 'revoked', 'archived', 'lifecycleProcessed', 'remaining');
	}

	private function suspendArchivedLinks(): int {
		$suspended = 0;
		foreach ($this->galleries->findArchivedWithActiveLinks() as $gallery) {
			try {
				$suspended += $this->shares->reconcileArchived($gallery);
			} catch (\Throwable $exception) {
				$this->logger->error('Links of archived gallery {gallery} could not be suspended', ['gallery' => $gallery->getId(), 'exception' => $exception]);
			}
		}
		return $suspended;
	}

	/** @return array{revoked: int, archived: int, processed: int} */
	private function automateGalleries(int $now): array {
		if (!$this->capabilities->feature('lifecycleAutomation')) return ['revoked' => 0, 'archived' => 0, 'processed' => 0];
		$revoked = 0;
		$archived = 0;
		$processed = 0;
		foreach ($this->galleries->findLifecycleCandidates($now) as $gallery) {
			$processed++;
			try {
				$settings = GallerySettings::fromArray(json_decode($gallery->getSettings(), true, flags: JSON_THROW_ON_ERROR));
				$rule = $settings->lifecycle;
				if (!$rule->enabled) {
					$this->lifecycleSchedule->project($gallery, $now, false);
					$this->galleries->updateLifecycleProjection($gallery);
					continue;
				}

				$revokeAt = $this->lifecycleSchedule->revokeTimestamp($gallery->getCompletedAt(), $rule);
				if ($gallery->getShareToken() !== null && $revokeAt !== null && $now < $revokeAt) {
					foreach (array_values(array_unique($rule->reminderDays)) as $days) {
						if ($now < $revokeAt - $days * 86400) continue;
						$key = $revokeAt . ':' . $days;
						if ($this->activity->recordOnce($gallery, 'lifecycle.reminder', $key, ['days' => $days, 'actionAt' => $revokeAt])) {
							$this->notifications->signalCategory((int)$gallery->getId(), $gallery->getOwnerUid(), 'lifecycle');
						}
					}
				}
				if ($gallery->getShareToken() !== null && $revokeAt !== null && $revokeAt <= $now) {
					$this->shares->revoke($gallery);
					$this->activity->recordOnce($gallery, 'lifecycle.revoked', (string)$revokeAt, ['actionAt' => $revokeAt]);
					$this->notifications->signalCategory((int)$gallery->getId(), $gallery->getOwnerUid(), 'revoked');
					$revoked++;
				}
				if ($gallery->getShareToken() === null && $gallery->getRevokedAt() !== null
					&& $gallery->getRevokedAt() + $rule->archiveAfterDays * 86400 <= $now) {
					$gallery->setStatus('archived');
					$gallery->setArchivedAt($now);
					$gallery->setUpdatedAt($now);
					$gallery->setRevision($gallery->getRevision() + 1);
					$this->galleries->update($gallery);
					$this->retention->assignOnArchive($gallery, 'system:lifecycle');
					$this->activity->recordOnce($gallery, 'lifecycle.archived', (string)$gallery->getArchivedAt(), ['actionAt' => $gallery->getArchivedAt()]);
					$archived++;
				}
				$this->lifecycleSchedule->project($gallery, $now, false);
				$this->galleries->updateLifecycleProjection($gallery);
			} catch (\Throwable $exception) {
				// One broken gallery must not keep the links of all others open.
				$this->logger->error('Automatic revoking or archiving failed for gallery {gallery}', ['gallery' => $gallery->getId(), 'exception' => $exception]);
			}
		}
		return compact('revoked', 'archived', 'processed');
	}

	private function cleanupUploads(int $now): int {
		$rows = $this->repository->expiredUploads(
			$now - $this->policies->get('pendingUploadRetentionHours') * 3600,
			$now - $this->policies->get('completedUploadRetentionDays') * 86400,
			self::BATCH_SIZE,
		);
		if ($rows === []) {
			return 0;
		}
		foreach ($rows as $row) {
			$this->privateInbox->delete((string)$row['upload_id']);
			try {
				$this->appData->getFolder('guest-uploads')->getFolder($row['upload_id'])->delete();
			} catch (\OCP\Files\NotFoundException) {
			}
		}
		$ids = array_map(static fn (array $row): int => (int)$row['id'], $rows);
		return $this->repository->deleteUploads($ids);
	}

	private function cleanupOwnerUploads(int $before): int {
		try {
			$root = $this->appData->getFolder('owner-uploads');
		} catch (\OCP\Files\NotFoundException) {
			return 0;
		}
		$deleted = 0;
		foreach ($root->getDirectoryListing() as $session) {
			if ($deleted >= self::BATCH_SIZE || !$session instanceof \OCP\Files\SimpleFS\ISimpleFolder) continue;
			try {
				$manifestFile = $session->getFile('manifest.json');
				if ($manifestFile->getMTime() >= $before) continue;
				$manifest = json_decode($manifestFile->getContent(), true);
				if (is_array($manifest) && is_string($manifest['ownerUid'] ?? null) && is_string($manifest['stagingName'] ?? null)) {
					$this->folders->discardStagedMedia(
						$manifest['ownerUid'], (int)($manifest['folderId'] ?? 0), (string)($manifest['path'] ?? ''),
						$manifest['stagingName'], isset($manifest['stagingFileId']) ? (int)$manifest['stagingFileId'] : null,
					);
				}
				$session->delete();
				$deleted++;
			} catch (\OCP\Files\NotFoundException) {
				$session->delete();
				$deleted++;
			}
		}
		return $deleted;
	}

	private function cleanupOrphanMetadata(): int {
		return $this->repository->cleanupOrphans();
	}

	private function cleanupVideoDerivatives(int $before): int {
		$rows = $this->videoDerivatives->expired($before, self::BATCH_SIZE);
		if ($rows === []) return 0;
		try {
			$folder = $this->appData->getFolder('video-derivatives');
			foreach ($rows as $row) foreach ([$row['storage_key'], $row['poster_key']] as $key) {
				if (!is_string($key)) continue;
				try {
					$folder->getFile($key)->delete();
				} catch (\OCP\Files\NotFoundException) {
				}
			}
		} catch (\OCP\Files\NotFoundException) {
		}
		return $this->videoDerivatives->delete(array_column($rows, 'id'));
	}
}
