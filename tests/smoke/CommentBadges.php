<?php

declare(strict_types=1);

define('OC_CONSOLE', 1);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $error): void { fwrite(STDERR, $error->getMessage() . "\n"); exit(1); });

use OCA\ProofingGallery\Db\CollaborationRepository;
use OCA\ProofingGallery\Db\CommentReadRepository;
use OCA\ProofingGallery\Db\Guest;
use OCA\ProofingGallery\Db\PurgeRepository;
use OCA\ProofingGallery\Domain\CollaborationActor;
use OCP\DB\QueryBuilder\IQueryBuilder;

$db = \OCP\Server::get(\OCP\IDBConnection::class);
$comments = \OCP\Server::get(CollaborationRepository::class);
$reads = \OCP\Server::get(CommentReadRepository::class);
$users = \OCP\Server::get(\OCP\IUserManager::class);
$alice = CollaborationActor::user($users->get('admin') ?? throw new RuntimeException('Missing test account'));
$guest = new Guest(); $guest->setId(700001); $guest->setPublicId('badge-guest'); $guest->setDisplayName('Guest'); $guest->setCreatedAt(time());
$bob = CollaborationActor::guest($guest);
$galleryId = 700001; $fileId = 700001;

try {
	$first = $comments->insertComment($galleryId, $bob->guestId(), null, $fileId, 'First', null, time());
	$second = $comments->insertComment($galleryId, null, $alice->userUid(), $fileId, 'Reply', null, time());
	$reads->acknowledge($galleryId, $fileId, $alice, [$first]);
	$reads->acknowledge($galleryId, $fileId, $alice, [$first]);
	$byId = static fn (array $rows): array => array_column($rows, null, 'id');
	$forAlice = $byId($reads->comments($galleryId, $alice, false));
	$forBob = $byId($reads->comments($galleryId, $bob, false));
	if ($forAlice[$first]['read_id'] === null || $forBob[$first]['read_id'] !== null) throw new RuntimeException('Read state was not individual or idempotent');
	if (count($reads->comments($galleryId, $bob, true)) !== 1 || $reads->comments($galleryId, null, true) !== []) throw new RuntimeException('Private feedback leaked');
	$reads->acknowledge($galleryId, $fileId, $bob, [$second]);
	$export = \OCP\Server::get(PurgeRepository::class)->guestData((int)$bob->guestId());
	if (count($export['proofing_comment_reads'] ?? []) !== 1 || (int)$export['proofing_comment_reads'][0]['comment_id'] !== $second) throw new RuntimeException('Guest export omitted read state or included another viewer');
	$later = $comments->insertComment($galleryId, $bob->guestId(), null, $fileId, 'Later', null, time());
	if ($byId($reads->comments($galleryId, $alice, false))[$later]['read_id'] !== null) throw new RuntimeException('Later comment was marked read');
	$comments->updateComment($galleryId, $bob->guestId(), null, $first, 'Edited', time());
	if ($byId($reads->comments($galleryId, $alice, false))[$first]['read_id'] === null) throw new RuntimeException('Edit reset read state');
	$comments->deleteComment($galleryId, $bob->guestId(), null, $first, time());
	if (isset($byId($reads->comments($galleryId, $alice, false))[$first])) throw new RuntimeException('Deleted comment counted');
	echo "Individual comment receipts, private visibility, idempotence, guest export, later arrivals, edits and deletion passed.\n";
} finally {
	foreach (['proofing_comment_reads', 'proofing_comments'] as $table) {
		$qb = $db->getQueryBuilder();
		$qb->delete($table)->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))->executeStatement();
	}
}
