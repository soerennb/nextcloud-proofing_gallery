<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCP\Constants;
use OCP\Files\Node;
use OCP\Files\Storage\ISharedStorage;
use OCP\Share\IShare;

/**
 * Limits a gallery inherits from a folder somebody else shared with its owner.
 *
 * Nextcloud checks these rights only for the node a link share points at. Collections and
 * links limited to several folders point at an empty anchor folder instead, so the app has
 * to check the real source itself. The answers depend on the received share only, never on
 * the visitor who happens to be signed in.
 */
final class SourceSharingRights {
	/** Whether the owner may pass the node on; false for a received share without resharing. */
	public static function mayPublish(Node $node): bool {
		$share = self::receivedShare($node);
		return $share === null || ($share->getPermissions() & Constants::PERMISSION_SHARE) !== 0;
	}

	/** Whether originals may be handed out; false for a received share that is view-only. */
	public static function mayDownload(Node $node): bool {
		$share = self::receivedShare($node);
		return $share === null
			|| (!$share->getHideDownload() && $share->getAttributes()?->getAttribute('permissions', 'download') !== false);
	}

	/** For the moment a link is created, when the owner is acting: includes Nextcloud's sharing settings for that person. */
	public static function assertShareable(Node $node): void {
		if (!$node->isShareable()) throw new \InvalidArgumentException('You are not allowed to share this folder or file');
	}

	private static function receivedShare(Node $node): ?IShare {
		$storage = $node->getStorage();
		if (!$storage->instanceOfStorage(ISharedStorage::class)) return null;
		/** @var ISharedStorage $storage */
		return $storage->getShare();
	}
}
