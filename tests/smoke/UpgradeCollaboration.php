<?php

declare(strict_types=1);

define('OC_CONSOLE', 1);
require '/var/www/html/lib/base.php';
set_exception_handler(static function (Throwable $error): void {
	fwrite(STDERR, $error->getMessage() . "\n");
	exit(1);
});

$db = \OCP\Server::get(\OCP\IDBConnection::class);
$qb = $db->getQueryBuilder();
$galleryId = (int)$qb->select('id')->from('proofing_galleries')
	->where($qb->expr()->eq('slug', $qb->createNamedParameter('upgrade-existing')))->executeQuery()->fetchOne();
if ($galleryId < 1) throw new RuntimeException('Upgrade sentinel gallery missing');
$insert = static function (string $table, array $values) use ($db): void {
	$qb = $db->getQueryBuilder();
	$qb->insert($table)->values(array_map(static fn ($value) => $qb->createNamedParameter($value), $values))->executeStatement();
};
$rows = static function (string $table) use ($db, $galleryId): array {
	$qb = $db->getQueryBuilder();
	$result = $qb->select('*')->from($table)
		->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId)))->orderBy('id')->executeQuery();
	try { return $result->fetchAllAssociative(); } finally { $result->closeCursor(); }
};
$feedback = ['gallery_id' => $galleryId, 'file_id' => 1, 'guest_id' => null, 'actor_uid' => 'upgrade-reviewer', 'kind' => 'color', 'value' => 'old', 'created_at' => 1, 'updated_at' => 1];
if (($argv[1] ?? '') === 'seed') {
	$qb = $db->getQueryBuilder();
	$installed = $qb->select('version')->from('migrations')
		->where($qb->expr()->eq('app', $qb->createNamedParameter('proofing_gallery')))
		->executeQuery()->fetchAllAssociative();
	$versions = array_column($installed, 'version');
	$hasAccountUniqueness = in_array('000130Date20260903', $versions, true);
	// Only seed legacy rounds when the baseline supports links but has no binding yet.
	if (in_array('000136Date20260902', $versions, true) && !in_array('000157Date20261230', $versions, true)) {
		foreach ([81001 => 1, 81002 => 0, 81003 => 2, 81004 => 1] as $link => $count) {
			$guest = $link === 81004 ? 424242 : null;
			$actor = $guest === null ? 'upgrade-reviewer' : null;
			$base = ['gallery_id' => $galleryId, 'public_link_id' => $link, 'created_at' => 1, 'updated_at' => 2];
			$insert('proofing_review_rounds', [...$base, 'round_number' => 1, 'status' => $guest ? 'approved' : 'submitted',
				'submitted_at' => 2, 'submitted_by_guest_id' => $guest, 'submitted_by_actor_uid' => $actor]);
			for ($i = 0; $i < $count; $i++) {
				$insert('proofing_selections', [...$base, 'guest_id' => $guest, 'actor_uid' => $actor, 'public_id' => "review-$link-$i",
					'name' => 'Upgrade', 'message' => '', 'status' => $guest ? 'completed' : 'submitted']);
			}
			$insert('proofing_selections', [...$base, 'actor_uid' => 'other-reviewer', 'public_id' => "other-$link",
				'name' => 'Other', 'message' => '', 'status' => 'submitted', 'updated_at' => 3]);
		}
		file_put_contents('/tmp/pg-review-fixtures', 'seeded');
	}
	// Current release baselines already reject duplicates; older baselines
	// still exercise the migration that retains the greatest-ID value.
	if (!$hasAccountUniqueness) $insert('proofing_feedback', $feedback);
	$insert('proofing_feedback', [...$feedback, 'value' => 'new', 'updated_at' => 2]);
	$insert('proofing_comments', ['gallery_id' => $galleryId, 'file_id' => 1, 'guest_id' => 424242, 'actor_uid' => null, 'parent_id' => null, 'body' => 'Historical guest pin', 'created_at' => 1]);
	$comment = (int)$db->lastInsertId('proofing_comments');
	$insert('proofing_annotations', ['gallery_id' => $galleryId, 'file_id' => 1, 'comment_id' => $comment, 'x' => 6700, 'y' => 4200, 'width' => 800, 'height' => 800]);
	echo ($hasAccountUniqueness ? 'Seeded unique account feedback' : 'Seeded duplicate account feedback') . " and historical guest annotation.\n";
	exit(0);
}
if (is_file('/tmp/pg-review-fixtures')) {
	foreach ($rows('proofing_review_rounds') as $row) {
		if (!array_key_exists('submitted_due_date', $row) || $row['submitted_due_date'] !== null) throw new RuntimeException('Unexpected historical review deadline');
	}
	$rounds = array_column($rows('proofing_review_rounds'), 'selection_id', 'public_link_id');
	$selections = array_column($rows('proofing_selections'), 'id', 'public_id');
	foreach ([81001, 81002, 81003, 81004] as $link) {
		$expected = in_array($link, [81001, 81004], true) ? $selections["review-$link-0"] : null;
		if (!array_key_exists($link, $rounds) || $rounds[$link] !== $expected) throw new RuntimeException("Incorrect review binding for $link");
	}
	echo "Verified review selection bindings for guests, accounts, missing and ambiguous submissions.\n";
}
$values = $rows('proofing_feedback');
if (count($values) !== 1 || $values[0]['value'] !== 'new') throw new RuntimeException('Upgrade did not retain greatest-ID account feedback');
$comments = $rows('proofing_comments');
$annotations = $rows('proofing_annotations');
if (count($comments) !== 1 || $comments[0]['body'] !== 'Historical guest pin' || (int)$comments[0]['guest_id'] !== 424242 || $comments[0]['actor_uid'] !== null || $comments[0]['resolved_at'] !== null
	|| count($annotations) !== 1 || (int)$annotations[0]['x'] !== 6700 || (int)$annotations[0]['y'] !== 4200) {
	throw new RuntimeException('Upgrade changed historical guest authorship, coordinates or open conversation state');
}
$qb = $db->getQueryBuilder();
$versions = $qb->select('version')->from('migrations')->where($qb->expr()->eq('app', $qb->createNamedParameter('proofing_gallery')))->executeQuery()->fetchAllAssociative();
foreach (['000130Date20260903', '000140Date20260908', '000155Date20261212', '000157Date20261230', '000158Date20261230'] as $version) {
	if (!in_array($version, array_column($versions, 'version'), true)) throw new RuntimeException('Missing collaboration migration: ' . $version);
}
foreach (['proofing_guest_ratings' => 'actor_uid', 'proofing_review_rounds' => 'submitted_by_actor_uid', 'proofing_events' => 'recipient_uid'] as $table => $column) {
	$qb = $db->getQueryBuilder();
	$qb->select($column)->from($table)->setMaxResults(1)->executeQuery()->closeCursor();
}
$db->beginTransaction();
$rejected = false;
try {
	$insert('proofing_feedback', $feedback);
} catch (\OCP\DB\Exception $exception) {
	if ($exception->getReason() !== \OCP\DB\Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION) throw $exception;
	$rejected = true;
} finally {
	$db->rollBack();
}
if (!$rejected) throw new RuntimeException('Account feedback uniqueness not enforced');
echo "Collaboration upgrade preserves guests and open pins, deduplicates accounts and installs required migrations.\n";
