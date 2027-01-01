<?php

declare(strict_types=1);

// Creates or removes one published gallery for scripts/test-file-offload.sh.
define('OC_CONSOLE', 1);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $error): void { fwrite(STDERR, $error . "\n"); exit(1); });

use OCA\ProofingGallery\Db\GalleryMapper;
use OCA\ProofingGallery\Db\PublicLinkMapper;
use OCA\ProofingGallery\Service\GalleryService;
use OCA\ProofingGallery\Service\PublicShareService;

$get = static fn (string $class) => \OCP\Server::get($class);
$get(\OCP\IUserSession::class)->setUser($get(\OCP\IUserManager::class)->get('admin'));
$root = $get(\OCP\Files\IRootFolder::class)->getUserFolder('admin');

if (($argv[1] ?? '') === 'remove') {
	$gallery = $get(GalleryMapper::class)->find((int)$argv[2]);
	$folder = $root->getFirstNodeById((int)$gallery->getFolderId());
	$get(PublicShareService::class)->revoke($gallery);
	$get(GalleryMapper::class)->delete($gallery);
	$folder?->delete();
	exit(0);
}

$folder = $root->newFolder('FileOffload-' . bin2hex(random_bytes(5)));
// Larger than one PHP chunk, with a name that needs encoding in the header.
$file = $folder->newFile('Größe 100% #1.jpg', file_get_contents('/var/www/html/custom_apps/proofing_gallery/tests/e2e/fixtures/kiosk.jpg') . random_bytes(3 * 1048576));
$gallery = $get(GalleryService::class)->create('admin', 'File offload', (int)$folder->getId(), [], 'folder', 'proofing');
$gallery = $get(PublicShareService::class)->publish($gallery, null, null, 'all');
$links = $get(PublicLinkMapper::class)->findForGallery((int)$gallery->getId());
echo implode(' ', [$gallery->getId(), $links[0]->getToken(), $file->getId(), $file->getSize(), hash('sha256', $file->getContent())]) . "\n";
