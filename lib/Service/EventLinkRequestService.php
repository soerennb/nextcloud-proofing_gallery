<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\BackgroundJob\SendEventLinkRequestJob;
use OCA\ProofingGallery\Db\EventWaveRepository;
use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Db\PublicLink;
use OCP\BackgroundJob\IJobList;
use OCP\ICache;
use OCP\ICacheFactory;
use OCP\Security\ICrypto;

/**
 * Guests on an event's main link ask for their personal link again.
 *
 * The request never reveals whether an address was invited: it is accepted the same way for
 * every well-formed address, and a background job looks for a matching recipient and resends
 * the invitation. Each address may ask once per hour, and a gallery accepts a bounded number
 * of requests per hour, on top of the per-IP limit on the route.
 */
final class EventLinkRequestService {
	public const ADDRESS_WINDOW = 3600;
	public const GALLERY_LIMIT = 300;
	/** A recipient invited this recently is not emailed again. */
	public const RESEND_GAP = 900;

	private ?ICache $cache;

	public function __construct(
		private EventWaveRepository $waves,
		private IJobList $jobs,
		private ICrypto $crypto,
		ICacheFactory $caches,
	) {
		$this->cache = $caches->isAvailable() ? $caches->createDistributed('proofing_gallery_link_request') : null;
	}

	/** Whether this link is an event's shared main link, the only place that offers the request. */
	public function available(Gallery $gallery, PublicLink $link): bool {
		return $gallery->getDeliveryMode() === 'event'
			&& $gallery->getArchivedAt() === null
			&& !$this->waves->isRecipientLink((int)$gallery->getId(), (int)$link->getId());
	}

	public function request(Gallery $gallery, PublicLink $link, string $email): void {
		if (!$this->available($gallery, $link)) throw new \DomainException('Link requests are not available for this link');
		$email = self::normalize($email);
		if (!$this->admit((int)$gallery->getId(), $email)) return;
		$this->jobs->add(SendEventLinkRequestJob::class, ['galleryId' => (int)$gallery->getId(), 'email' => $this->crypto->encrypt($email)]);
	}

	public static function normalize(string $email): string {
		return mb_strtolower(trim($email));
	}

	/**
	 * The recipients the requested address belongs to and who were not invited within the last $gap seconds.
	 * @param list<array{id: int, email_cipher: string, invited_at: ?int}> $recipients
	 * @param callable(string): string $decrypt
	 * @return list<int>
	 */
	public static function matchingRecipients(string $email, array $recipients, callable $decrypt, int $now, int $gap = self::RESEND_GAP): array {
		$email = self::normalize($email);
		$ids = [];
		foreach ($recipients as $recipient) {
			try {
				$candidate = self::normalize($decrypt($recipient['email_cipher']));
			} catch (\Throwable) {
				continue;
			}
			if (!hash_equals($candidate, $email)) continue;
			if ($recipient['invited_at'] !== null && $now - $recipient['invited_at'] < $gap) continue;
			$ids[] = $recipient['id'];
		}
		return $ids;
	}

	/** Admits one request per address and window and at most GALLERY_LIMIT per gallery and window. */
	public function admit(int $galleryId, string $email): bool {
		if ($this->cache === null) return true;
		$addressKey = 'a:' . hash('sha256', $galleryId . "\0" . $email);
		if ($this->cache->get($addressKey) !== null) return false;
		$galleryKey = 'g:' . $galleryId;
		// Not atomic, which is fine for a ceiling: a few requests too many in a race do no harm.
		$count = (int)$this->cache->get($galleryKey) + 1;
		if ($count > self::GALLERY_LIMIT) return false;
		$this->cache->set($galleryKey, $count, self::ADDRESS_WINDOW);
		$this->cache->set($addressKey, 1, self::ADDRESS_WINDOW);
		return true;
	}
}
