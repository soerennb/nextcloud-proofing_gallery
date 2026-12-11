<?php

declare(strict_types=1);

// Permanent gallery deletion against a real Nextcloud: the source folder offer, scheduled
// and immediate deletion, the trash move and the removal of cached derivatives.

define('OC_CONSOLE', 1);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $error): void { fwrite(STDERR, (string)$error . "\n"); exit(1); });

use OCA\ProofingGallery\Db\GalleryMapper;
use OCA\ProofingGallery\Db\PurgeRepository;
use OCA\ProofingGallery\Service\DerivativeCache;
use OCA\ProofingGallery\Service\GalleryService;
use OCA\ProofingGallery\Service\GallerySourceFolder;
use OCA\ProofingGallery\Service\PrivacyService;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;

$get = static fn (string $class) => \OC::$server->get($class);
$assert = static function (bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); };
$owner = 'admin';
$get(\OCP\IUserSession::class)->setUser($get(\OCP\IUserManager::class)->get($owner));
$userFolder = $get(IRootFolder::class)->getUserFolder($owner);
$galleries = $get(GalleryService::class);
$privacy = $get(PrivacyService::class);
$purge = $get(PurgeRepository::class);
$db = $get(IDBConnection::class);
$gif = base64_decode('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', true);
$name = '__permanent-delete-' . bin2hex(random_bytes(6));
$parent = $userFolder->newFolder($name);
$created = [];
$derivativeCount = static function (int $fileId) use ($db): int {
	$qb = $db->getQueryBuilder();
	return (int)$qb->select($qb->func()->count('*'))->from('proofing_derivatives')
		->where($qb->expr()->eq('file_id', $qb->createNamedParameter($fileId)))->executeQuery()->fetchOne();
};

try {
	$lone = $parent->newFolder('lone');
	$photo = $lone->newFile('photo.gif', $gif);
	$nested = $parent->newFolder('nested');
	$nested->newFolder('inner')->newFile('inner.gif', $gif);

	// A gallery on a folder that no other gallery touches can take its folder along.
	$loneGallery = $created[] = $galleries->create($owner, 'Permanent delete: lone', (int)$lone->getId(), []);
	$loneId = (int)$loneGallery->getId();
	$get(\OCA\ProofingGallery\Service\MediaIndexService::class)->rebuild($loneGallery);
	$assert($purge->galleryFileIds($loneId, 0, 10) === [(int)$photo->getId()], 'The gallery file index does not list the photo');
	$cache = $get(DerivativeCache::class);
	$cache->store('watermark', hash('sha256', $name . 'grid'), 'webp', 'grid', (int)$photo->getId());
	$cache->store('web-jpeg', hash('sha256', $name . 'jpeg'), 'jpg', 'jpeg', (int)$photo->getId());
	$assert($derivativeCount((int)$photo->getId()) === 2, 'Derivatives were not recorded with their file');

	// Galleries on a folder and on a folder inside it protect each other's files.
	$outerGallery = $created[] = $galleries->create($owner, 'Permanent delete: outer', (int)$nested->getId(), []);
	$innerGallery = $created[] = $galleries->create($owner, 'Permanent delete: inner', (int)$nested->get('inner')->getId(), []);
	$sources = $get(GallerySourceFolder::class);
	$assert($sources->inspect($outerGallery)['reason'] === GallerySourceFolder::REASON_IN_USE, 'A folder holding another gallery was offered for deletion');
	$assert($sources->inspect($innerGallery)['reason'] === GallerySourceFolder::REASON_IN_USE, 'A folder inside another gallery was offered for deletion');
	$lonePreview = $privacy->preview($loneGallery);
	$assert($lonePreview['source']['available'] === true && $lonePreview['source']['path'] === '/' . $name . '/lone', 'The unshared folder was not offered: ' . json_encode($lonePreview['source']));

	// Deletion needs an archived gallery and refuses a folder other galleries rely on.
	$archivedOuter = $galleries->archive($owner, (int)$outerGallery->getId());
	try {
		$privacy->schedule($archivedOuter, $owner, false, true);
		throw new LogicException('A shared source folder was accepted for deletion');
	} catch (InvalidArgumentException) {
	}

	// A scheduled deletion waits for the grace period and can be cancelled.
	$scheduled = $privacy->schedule($archivedOuter, $owner);
	$assert($scheduled['executeAfter'] > time() + 29 * 86400 && $scheduled['immediate'] === false && $scheduled['deleteSource'] === false, 'Scheduled deletion has the wrong timing or options');
	$privacy->cancel($archivedOuter, (int)$scheduled['id'], $owner);
	$assert($purge->active((int)$archivedOuter->getId()) === null, 'Cancelled deletion stayed active');

	// Immediate deletion with the folder: gallery, derivatives and folder are gone, the folder is in the trash.
	$archivedLone = $galleries->archive($owner, $loneId);
	$result = $privacy->schedule($archivedLone, $owner, true, true);
	$assert($result['status'] === 'completed', 'Immediate deletion of a one-photo gallery did not finish in the request: ' . json_encode($result));
	$assert($derivativeCount((int)$photo->getId()) === 0, 'Derivatives of the deleted gallery remained');
	try { $get(GalleryMapper::class)->find($loneId); throw new LogicException('Gallery row survived the deletion'); }
	catch (\OCP\AppFramework\Db\DoesNotExistException) {}
	$assert(!$parent->nodeExists('lone'), 'Source folder was not removed');
	$trash = array_map(static fn ($item): string => $item->getName(), \OCA\Files_Trashbin\Helper::getTrashFiles('/', $owner));
	$assert(in_array('lone', $trash, true), 'Source folder is not in the trash');
	$assert($parent->nodeExists('nested/inner/inner.gif'), 'Deleting one gallery touched another gallery\'s files');
	array_shift($created);
} finally {
	foreach ($created as $gallery) {
		foreach (PurgeRepository::TABLES as $table) while ($purge->deleteBatch($table, (int)$gallery->getId(), 1000) > 0) {}
		$query = $db->getQueryBuilder();
		$query->delete('proofing_purge_requests')->where($query->expr()->eq('gallery_id', $query->createNamedParameter((int)$gallery->getId())))->executeStatement();
	}
	$parent->delete();
	foreach (\OCA\Files_Trashbin\Helper::getTrashFiles('/', $owner) as $item) {
		if (in_array($item->getName(), ['lone', $name], true)) \OCA\Files_Trashbin\Trashbin::delete($item->getName(), $owner, $item->getMtime());
	}
}
echo "Permanent gallery deletion verified.\n";
