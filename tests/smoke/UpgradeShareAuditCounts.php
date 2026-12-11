<?php

declare(strict_types=1);

define('OC_CONSOLE', 1);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $error): void { fwrite(STDERR, $error->getMessage() . "\n"); exit(1); });

use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Db\QueryResult;
use OCA\ProofingGallery\Service\ShareAuditService;
use OCP\DB\QueryBuilder\IQueryBuilder;

$db = \OCP\Server::get(\OCP\IDBConnection::class);
$link = static function () use ($db): array {
	$q = $db->getQueryBuilder();
	$rows = QueryResult::rows($q->select('id', 'gallery_id')->from('proofing_public_links')->where($q->expr()->eq('token', $q->createNamedParameter('upgrade-existing-token')))->executeQuery());
	if (count($rows) !== 1) throw new RuntimeException('Share-audit fixture link is missing');
	return ['id' => (int)$rows[0]['id'], 'gallery_id' => (int)$rows[0]['gallery_id']];
};
$views = static function (int $linkId) use ($db): array {
	$q = $db->getQueryBuilder();
	return QueryResult::rows($q->select('*')->from('proofing_share_audit')
		->where($q->expr()->eq('public_link_id', $q->createNamedParameter($linkId, IQueryBuilder::PARAM_INT)))
		->andWhere($q->expr()->eq('event_type', $q->createNamedParameter('view')))
		->orderBy('id')->executeQuery());
};

$fixture = $link();
if (($argv[1] ?? 'verify') === 'seed') {
	// Two legacy per-visit rows from a past hour.
	foreach ([1000, 1100] as $createdAt) {
		$q = $db->getQueryBuilder();
		$q->insert('proofing_share_audit')->values([
			'gallery_id' => $q->createNamedParameter($fixture['gallery_id'], IQueryBuilder::PARAM_INT),
			'public_link_id' => $q->createNamedParameter($fixture['id'], IQueryBuilder::PARAM_INT),
			'event_type' => $q->createNamedParameter('view'),
			'outcome' => $q->createNamedParameter('success'),
			'created_at' => $q->createNamedParameter($createdAt, IQueryBuilder::PARAM_INT),
		])->executeStatement();
	}
	echo "Seeded two legacy per-visit audit rows.\n";
	exit(0);
}

$before = $views($fixture['id']);
if (count($before) !== 2 || array_map(static fn (array $row): int => (int)$row['hits'], $before) !== [1, 1]) {
	throw new RuntimeException('Upgrade did not keep legacy per-visit audit rows as single events');
}
$entity = new PublicLink();
$entity->setId($fixture['id']);
$entity->setGalleryId($fixture['gallery_id']);
$audit = \OCP\Server::get(ShareAuditService::class);
$audit->recordView($entity);
$audit->recordView($entity);
$audit->recordView($entity);
$after = $views($fixture['id']);
$current = array_values(array_filter($after, static fn (array $row): bool => (int)$row['created_at'] > 1100));
if (count($after) !== 3 || count($current) !== 1 || (int)$current[0]['hits'] !== 3) {
	throw new RuntimeException('Gallery views were not counted in one row per link and hour');
}
echo "Upgrade keeps legacy audit rows and counts new views per link and hour.\n";
