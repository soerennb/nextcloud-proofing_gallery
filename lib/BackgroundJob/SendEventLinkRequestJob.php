<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\BackgroundJob;

use OCA\ProofingGallery\Db\EventWaveRepository;
use OCA\ProofingGallery\Db\GalleryMapper;
use OCA\ProofingGallery\Service\EventLinkRequestService;
use OCA\ProofingGallery\Service\EventRecipientService;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\BackgroundJob\QueuedJob;
use OCP\IAppConfig;
use OCP\Security\ICrypto;
use Psr\Log\LoggerInterface;

/** Resends the personal link to an invited event recipient who asked for it on the main link. */
final class SendEventLinkRequestJob extends QueuedJob {
	public const ACTOR = 'guest-link-request';

	public function __construct(
		ITimeFactory $time,
		private GalleryMapper $galleries,
		private EventWaveRepository $waves,
		private EventRecipientService $recipients,
		private ICrypto $crypto,
		private IAppConfig $config,
		private LoggerInterface $logger,
	) {
		parent::__construct($time);
	}

	// Operators (and the E2E suite) may shorten the pause after an invitation; it never goes below zero.
	private function resendGap(): int {
		return max(0, $this->config->getValueInt('proofing_gallery', 'event_link_resend_gap', EventLinkRequestService::RESEND_GAP));
	}

	/** @param mixed $argument */
	protected function run($argument): void {
		if (!is_array($argument)) return;
		$galleryId = (int)($argument['galleryId'] ?? 0);
		$cipher = $argument['email'] ?? null;
		if ($galleryId < 1 || !is_string($cipher)) return;
		try {
			$gallery = $this->galleries->find($galleryId);
			$email = $this->crypto->decrypt($cipher);
		} catch (DoesNotExistException) {
			return;
		} catch (\Throwable $exception) {
			$this->logger->warning('Event link request could not be read', ['galleryId' => $galleryId, 'exception' => $exception]);
			return;
		}
		if ($gallery->getDeliveryMode() !== 'event' || $gallery->getArchivedAt() !== null) return;
		$matches = EventLinkRequestService::matchingRecipients($email, $this->waves->invitedRecipients($galleryId), fn (string $value): string => $this->crypto->decrypt($value), $this->time->getTime(), $this->resendGap());
		foreach ($matches as $recipientId) {
			try {
				$this->recipients->resend($gallery, $recipientId, '', self::ACTOR);
			} catch (\Throwable $exception) {
				$this->logger->warning('Requested event link could not be sent', ['galleryId' => $galleryId, 'recipientId' => $recipientId, 'exception' => $exception]);
			}
		}
	}
}
