<?php

declare(strict_types=1);

define('OC_CONSOLE', 1);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $error): void { fwrite(STDERR, $error->getMessage() . "\n"); exit(1); });

use OCA\ProofingGallery\Db\QueryResult;

$db = \OCP\Server::get(\OCP\IDBConnection::class);
$config = \OCP\Server::get(\OCP\IConfig::class);
if (($argv[1] ?? 'verify') === 'seed') {
	$q = $db->getQueryBuilder();
	$gallery = QueryResult::rows($q->select('*')->from('proofing_galleries')->where($q->expr()->eq('slug', $q->createNamedParameter('upgrade-existing')))->executeQuery())[0];
	unset($gallery['id']);
	$gallery['slug'] = 'upgrade-rejected-visibility';
	$gallery['share_token'] = null;
	$gallery['status'] = 'draft';
	$gallery['settings'] = json_encode(['security' => ['allowModeSwitch' => true, 'hideRejectedInPresentation' => false]], JSON_THROW_ON_ERROR);
	$q = $db->getQueryBuilder();
	$q->insert('proofing_galleries')->values(array_map(static fn ($value) => $q->createNamedParameter($value), $gallery))->executeStatement();
	echo "Seeded a gallery that still shows culling rejects.\n";
	exit(0);
}
$q = $db->getQueryBuilder();
$rows = QueryResult::rows($q->select('settings')->from('proofing_galleries')->where($q->expr()->eq('slug', $q->createNamedParameter('upgrade-rejected-visibility')))->executeQuery());
if (count($rows) !== 1) throw new RuntimeException('Rejected-visibility fixture was lost');
$security = json_decode($rows[0]['settings'], true, flags: JSON_THROW_ON_ERROR)['security'] ?? [];
if (($security['hideRejectedInPresentation'] ?? null) !== true || ($security['allowModeSwitch'] ?? null) !== true) throw new RuntimeException('Upgrade did not hide culling rejects or changed other security settings');
echo "Upgrade hides culling rejects from clients and keeps other security settings.\n";
