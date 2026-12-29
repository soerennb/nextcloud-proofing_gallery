<?php

declare(strict_types=1);

define('OC_CONSOLE', 1);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $error): void { fwrite(STDERR, $error->getMessage() . "\n"); exit(1); });

use OCA\ProofingGallery\Db\QueryResult;
use OCP\DB\QueryBuilder\IQueryBuilder;

$db = \OCP\Server::get(\OCP\IDBConnection::class);
// A link published by an older release, and a share that has nothing to do with the app.
$expected = ['upgrade-existing-token' => 16, 'upgrade-foreign-share' => 1];

if (($argv[1] ?? 'verify') === 'seed') {
	foreach (array_keys($expected) as $token) {
		$q = $db->getQueryBuilder();
		$q->insert('share')->values([
			'share_type' => $q->createNamedParameter(3, IQueryBuilder::PARAM_INT),
			'uid_owner' => $q->createNamedParameter('admin'),
			'uid_initiator' => $q->createNamedParameter('admin'),
			'item_type' => $q->createNamedParameter('folder'),
			'item_source' => $q->createNamedParameter('999999'),
			'file_source' => $q->createNamedParameter(999999, IQueryBuilder::PARAM_INT),
			'file_target' => $q->createNamedParameter('/upgrade'),
			'permissions' => $q->createNamedParameter(1, IQueryBuilder::PARAM_INT),
			'stime' => $q->createNamedParameter(1000, IQueryBuilder::PARAM_INT),
			'token' => $q->createNamedParameter($token),
		])->executeStatement();
	}
	echo "Seeded a readable gallery share and an unrelated share.\n";
	exit(0);
}

$q = $db->getQueryBuilder();
$rows = QueryResult::rows($q->select('token', 'permissions')->from('share')
	->where($q->expr()->in('token', $q->createNamedParameter(array_keys($expected), IQueryBuilder::PARAM_STR_ARRAY)))->executeQuery());
$actual = array_map('intval', array_column($rows, 'permissions', 'token'));
ksort($actual);
if ($actual !== $expected) throw new RuntimeException('Upgrade left unexpected native share permissions: ' . json_encode($actual));
$q = $db->getQueryBuilder();
$q->delete('share')->where($q->expr()->in('token', $q->createNamedParameter(array_keys($expected), IQueryBuilder::PARAM_STR_ARRAY)))->executeStatement();
echo "Upgrade closed native access to existing gallery links only.\n";
