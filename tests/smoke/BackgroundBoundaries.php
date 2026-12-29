<?php

declare(strict_types=1);

// One person's data must not stop background work for everybody else.
define('OC_CONSOLE', 1);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $error): void { fwrite(STDERR, (string)$error . "\n"); exit(1); });

use OCA\ProofingGallery\Db\GalleryMapper;
use OCA\ProofingGallery\Db\NotificationRepository;
use OCA\ProofingGallery\Db\PurgeRepository;
use OCA\ProofingGallery\Dto\PublicLinkConfiguration;
use OCA\ProofingGallery\Service\CollectionAnchorReconciler;
use OCA\ProofingGallery\Service\GalleryService;
use OCA\ProofingGallery\Service\ManagerService;
use OCA\ProofingGallery\Service\NotificationService;
use OCA\ProofingGallery\Service\PublicLinkManagerService;
use OCP\Constants;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\IUserManager;
use OCP\Share\IManager as ShareManager;
use OCP\Share\IShare;

$get = static fn (string $class) => \OC::$server->get($class);
$assert = static function (bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); };
$mode = $argv[1] ?? '';
if (!in_array($mode, ['cleanup', 'mail', 'owner'], true)) throw new InvalidArgumentException('Choose cleanup, mail or owner');
$suffix = bin2hex(random_bytes(4));
$db = $get(IDBConnection::class);
$users = $get(IUserManager::class);
$galleryIds = [];
$login = static fn ($user) => $get(\OCP\IUserSession::class)->setUser($user);
$owner = $users->createUser("e2e-bg-owner-$suffix", bin2hex(random_bytes(16)) . 'Aa1!');
$other = $users->createUser("e2e-bg-other-$suffix", bin2hex(random_bytes(16)) . 'Aa1!');
$files = static fn ($user) => $get(IRootFolder::class)->getUserFolder($user->getUID());
$pixel = base64_decode('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', true);
$makeGallery = static function () use ($get, $files, $login, $owner, $pixel, &$galleryIds) {
	$login($owner);
	$source = $files($owner)->newFolder('source');
	foreach (['a', 'b', 'c'] as $name) $source->newFolder($name)->newFile('photo.gif', $pixel);
	$gallery = $get(GalleryService::class)->create($owner->getUID(), 'Background fixture', (int)$source->getId(), []);
	$galleryIds[] = (int)$gallery->getId();
	return $gallery;
};

try {
	if ($mode === 'cleanup') {
		$login($other);
		$trap = $files($other)->newFolder('trap');
		$trap->newFolder(str_repeat('a', 32))->touch(time() - 7 * 86400);
		$shares = $get(ShareManager::class);
		$share = $shares->newShare()->setNode($trap)->setShareType(IShare::TYPE_USER)->setSharedBy($other->getUID())
			->setSharedWith($owner->getUID())->setPermissions(Constants::PERMISSION_READ);
		$share = $shares->createShare($share);
		$login($owner);
		$files($owner)->newFolder('.proofing-gallery');
		$share->setTarget('/.proofing-gallery/collections');
		$shares->moveShare($share, $owner->getUID());
		\OC_Util::tearDownFS();
		$assert($files($owner)->nodeExists('.proofing-gallery/collections/' . str_repeat('a', 32)), 'The trap is not in place');
		// Walk all batches: the cursor returns to the start after the last user.
		$config = $get(\OCP\IConfig::class);
		$config->deleteAppValue('proofing_gallery', 'collectionAnchorReconcileUserOffset');
		$blocked = 0;
		for ($run = 0; $run < 50; $run++) {
			$result = $get(CollectionAnchorReconciler::class)->reconcile(false);
			$blocked += $result['inaccessibleUsers'];
			if ($result['users'] < 100) break;
		}
		$assert($blocked > 0, 'The folder was not refused, so this test proves nothing');
		$assert($files($other)->nodeExists('trap/' . str_repeat('a', 32)), 'Cleanup deleted a folder of another user');
	}

	if ($mode === 'mail') {
		$gallery = $makeGallery();
		$id = (int)$gallery->getId();
		$get(ManagerService::class)->save($owner->getUID(), $id, 'user', $other->getUID(), 'viewer');
		$other->setSystemEMailAddress("reader-$suffix@example.com");
		$repository = $get(NotificationRepository::class);
		$subscribe = static fn ($user): int => (int)$repository->saveSubscription($id, $user->getUID(), ['comment.created'], true, false, [], 'immediate', 'en', bin2hex(random_bytes(24)), time())['id'];
		$broken = $subscribe($owner); // This account has no e-mail address.
		$healthy = $subscribe($other);
		$old = time() - 60;
		for ($event = 1; $event <= 450; $event++) $repository->enqueue($broken, 2_000_000_000 + $event, $old, $old);
		$repository->enqueue($healthy, 2_000_000_001, $old + 30, $old + 30);
		$states = static function (int $subscription) use ($db): array {
			$query = $db->getQueryBuilder();
			$result = $query->select('status')->from('proofing_notify_queue')->where($query->expr()->eq('subscription_id', $query->createNamedParameter($subscription)))->executeQuery();
			$states = array_count_values($result->fetchAll(PDO::FETCH_COLUMN));
			$result->closeCursor();
			return $states;
		};
		$get(NotificationService::class)->dispatch();
		$assert($states($healthy) === ['sent' => 1], 'A recipient without an address blocked the mail of somebody else: ' . json_encode($states($healthy)));
		for ($attempt = 0; $attempt < 5; $attempt++) $repository->retry($repository->claim($repository->pendingBySubscription(time() + 86400)[$broken] ?? [], time()), time());
		$assert(($states($broken)['failed'] ?? 0) > 0, 'Undeliverable mail is retried forever');
		// Access withdrawn while a digest is waiting.
		$repository->enqueue($healthy, 2_000_000_002, $old, $old);
		$query = $db->getQueryBuilder();
		$query->delete('proofing_managers')->where($query->expr()->eq('gallery_id', $query->createNamedParameter($id)))->executeStatement();
		$get(NotificationService::class)->dispatch();
		$assert($states($healthy) === ['sent' => 1, 'failed' => 1], 'A removed collaborator still received a digest: ' . json_encode($states($healthy)));
	}

	if ($mode === 'owner') {
		$gallery = $makeGallery();
		$id = (int)$gallery->getId();
		$gallery = $get(\OCA\ProofingGallery\Service\PublicShareService::class)->publish($gallery, null, null, 'none');
		$get(PublicLinkManagerService::class)->create($gallery, PublicLinkConfiguration::fromArray(['name' => 'Two folders', 'policy' => [], 'allowedRoots' => ['a', 'b']]));
		$login(null);
		$assert($owner->delete(), 'The owner could not be deleted');
		$assert($get(GalleryMapper::class)->find($id)->getStatus() === 'archived', 'The gallery of a deleted user stayed open');
		$assert($get(PurgeRepository::class)->active($id) !== null, 'The data of a deleted user is never removed');
	}
} finally {
	$purge = $get(PurgeRepository::class);
	foreach ($galleryIds as $id) {
		foreach (PurgeRepository::TABLES as $table) while ($purge->deleteBatch($table, $id, 1000) > 0) {}
		$query = $db->getQueryBuilder();
		$query->delete('proofing_purge_requests')->where($query->expr()->eq('gallery_id', $query->createNamedParameter($id)))->executeStatement();
	}
	foreach ([$owner, $other] as $user) $users->get($user->getUID())?->delete();
}
echo "Background boundary verified: {$mode}.\n";
