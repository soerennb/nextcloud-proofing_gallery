<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Domain\DownloadScope;
use OCA\ProofingGallery\Domain\PublicLinkPolicy;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Share\Exceptions\ShareNotFound;
use OCP\Share\IManager;

/** @phpstan-type BatchResult array{updated:int, skipped:int, failed:int, results:list<array{linkId:int, name:string, error:?string}>} */
final class EventDownloadPolicyBatch {
	public function __construct(
		private IManager $shares,
		private ITimeFactory $clock,
		private NativeShareRollback $rollback,
	) {
	}

	/**
	 * @param list<PublicLink> $links Current gallery links under the lifecycle lock
	 * @param list<int>|null $linkIds Only an omitted filter means all active links
	 * @param callable(PublicLink):void $persist
	 * @return BatchResult
	 */
	public function apply(array $links, DownloadScope $scope, ?array $linkIds, callable $persist): array {
		$targets = [];
		foreach ($links as $link) {
			if (!$link->getIsPrimary() && $link->getStatus() === 'active') $targets[(int)$link->getId()] = $link;
		}
		$skipped = count($links) - count($targets);
		if ($linkIds !== null) {
			if (!$linkIds || !array_is_list($linkIds)) throw new \InvalidArgumentException('Choose active event links');
			$selected = [];
			foreach ($linkIds as $id) {
				if (!is_int($id) || !isset($targets[$id]) || isset($selected[$id])) throw new \InvalidArgumentException('Invalid event link selection');
				$selected[$id] = $targets[$id];
			}
			$targets = $selected;
			$skipped = 0;
		}

		$results = [];
		$failed = 0;
		foreach ($targets as $id => $link) {
			$error = $this->update($link, $scope, $persist);
			if ($error !== null) $failed++;
			$results[] = ['linkId' => $id, 'name' => $link->getName(), 'error' => $error];
		}
		return ['updated' => count($results) - $failed, 'skipped' => $skipped, 'failed' => $failed, 'results' => $results];
	}

	/** @param callable(PublicLink):void $persist */
	private function update(PublicLink $link, DownloadScope $scope, callable $persist): ?string {
		try {
			$policy = PublicLinkPolicy::fromArray(json_decode($link->getPolicy(), true, flags: JSON_THROW_ON_ERROR))->jsonSerialize();
			$policy['downloadScope'] = $scope->value;
			$changed = clone $link;
			$changed->setPolicy(json_encode($policy, JSON_THROW_ON_ERROR));
			$changed->setUpdatedAt($this->clock->getTime());
		} catch (\Throwable) {
			return 'invalid_policy';
		}
		try {
			$share = $this->shares->getShareByToken($link->getToken());
			if ((int)$share->getId() !== $link->getCoreShareId()) return 'share_missing';
			$previous = $share->getHideDownload();
		} catch (ShareNotFound) {
			return 'share_missing';
		} catch (\Throwable) {
			return 'share_unavailable';
		}

		$hide = !$scope->allowsIndividual();
		$error = 'share_update_failed';
		try {
			if ($previous !== $hide) {
				$share->setHideDownload($hide);
				$this->shares->updateShare($share);
			}
			$error = 'policy_save_failed';
			$persist($changed);
			return null;
		} catch (\Throwable $original) {
			if ($previous === $hide) return $error;
			return $this->rollback->restore($share, ['hideDownload' => $previous], $original) ? $error : 'restore_failed';
		}
	}
}
