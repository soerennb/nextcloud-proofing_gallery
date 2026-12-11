<?php

declare(strict_types=1);

define('OC_CONSOLE', 1);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $error): void { fwrite(STDERR, $error->getMessage() . "\n"); exit(1); });

use OCA\ProofingGallery\Db\QueryResult;
use OCA\ProofingGallery\Migration\Version000151Date20261210;

$db = \OCP\Server::get(\OCP\IDBConnection::class);
$config = \OCP\Server::get(\OCP\IConfig::class);
if (($argv[1] ?? 'verify') === 'seed') {
	$q = $db->getQueryBuilder();
	$gallery = QueryResult::rows($q->select('*')->from('proofing_galleries')->where($q->expr()->eq('slug', $q->createNamedParameter('upgrade-existing')))->executeQuery())[0];
	unset($gallery['id']);
	// A baseline that already ran the migration offers the choice, so its stored `false` is
	// deliberate and must survive later upgrades; an older baseline never offered it.
	$baselineMigrated = class_exists(Version000151Date20261210::class);
	$gallery['slug'] = $baselineMigrated ? 'upgrade-rejected-visibility-chosen' : 'upgrade-rejected-visibility';
	$gallery['share_token'] = null;
	$gallery['status'] = 'draft';
	$gallery['settings'] = json_encode(['security' => ['allowModeSwitch' => true, 'hideRejectedInPresentation' => false]], JSON_THROW_ON_ERROR);
	$q = $db->getQueryBuilder();
	$q->insert('proofing_galleries')->values(array_map(static fn ($value) => $q->createNamedParameter($value), $gallery))->executeStatement();
	echo $baselineMigrated ? "Seeded a gallery that chose to show culling rejects.\n" : "Seeded a gallery that still shows culling rejects.\n";
	exit(0);
}
$q = $db->getQueryBuilder();
$rows = QueryResult::rows($q->select('slug', 'settings')->from('proofing_galleries')->where($q->expr()->like('slug', $q->createNamedParameter('upgrade-rejected-visibility%')))->executeQuery());
if (count($rows) !== 1) throw new RuntimeException('Rejected-visibility fixture was lost');
$security = json_decode($rows[0]['settings'], true, flags: JSON_THROW_ON_ERROR)['security'] ?? [];
if ($rows[0]['slug'] === 'upgrade-rejected-visibility-chosen') {
	if (($security['hideRejectedInPresentation'] ?? null) !== false || ($security['allowModeSwitch'] ?? null) !== true) throw new RuntimeException('Upgrade overrode a deliberate choice to show culling rejects');
	echo "Upgrade keeps a deliberate choice to show culling rejects.\n";
	exit(0);
}
if (($security['hideRejectedInPresentation'] ?? null) !== true || ($security['allowModeSwitch'] ?? null) !== true) throw new RuntimeException('Upgrade did not hide culling rejects or changed other security settings');
echo "Upgrade hides culling rejects from clients and keeps other security settings.\n";
