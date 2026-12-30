<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Migration;

use Closure;
use OCA\ProofingGallery\Db\QueryResult;
use OCP\DB\ISchemaWrapper;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\DB\Types;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

final class Version000157Date20261230 extends SimpleMigrationStep {
	public function __construct(private IDBConnection $db) {
	}

	/** @param array<string, mixed> $options */
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable('proofing_review_rounds');
		if (!$table->hasColumn('selection_id')) {
			$table->addColumn('selection_id', Types::BIGINT, ['notnull' => false, 'unsigned' => true]);
			$table->addIndex(['selection_id'], 'proof_review_selection');
		}
		return $schema;
	}

	/** @param array<string, mixed> $options */
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		$after = 0;
		do {
			$q = $this->db->getQueryBuilder();
			$rows = QueryResult::rows($q->select('*')->from('proofing_review_rounds')
				->where($q->expr()->gt('id', $q->createNamedParameter($after, IQueryBuilder::PARAM_INT)))
				->andWhere($q->expr()->isNull('selection_id'))
				->andWhere($q->expr()->in('status', $q->createNamedParameter(['submitted', 'approved'], IQueryBuilder::PARAM_STR_ARRAY)))
				->orderBy('id')->setMaxResults(200)->executeQuery());
			foreach ($rows as $round) {
				$after = (int)$round['id'];
				$selectionId = $this->uniqueSelection($round);
				if ($selectionId === null) {
					$output->warning('No unambiguous selection for review round #' . $after);
					continue;
				}
				$update = $this->db->getQueryBuilder();
				$update->update('proofing_review_rounds')
					->set('selection_id', $update->createNamedParameter($selectionId, IQueryBuilder::PARAM_INT))
					->where($update->expr()->eq('id', $update->createNamedParameter($after, IQueryBuilder::PARAM_INT)))
					->executeStatement();
			}
		} while (count($rows) === 200);
	}

	/** @param array<string, mixed> $round */
	private function uniqueSelection(array $round): ?int {
		$guest = $round['submitted_by_guest_id'];
		$user = $round['submitted_by_actor_uid'];
		if (($guest === null) === ($user === null) || $round['submitted_at'] === null) return null;
		$q = $this->db->getQueryBuilder();
		$q->select('id', 'actor_uid', 'status')->from('proofing_selections')
			->where($q->expr()->eq('gallery_id', $q->createNamedParameter((int)$round['gallery_id'], IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->eq('public_link_id', $q->createNamedParameter((int)$round['public_link_id'], IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->lte('created_at', $q->createNamedParameter((int)$round['submitted_at'], IQueryBuilder::PARAM_INT)))
			->andWhere($q->expr()->in('status', $q->createNamedParameter(['submitted', 'completed'], IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($q->expr()->isNull($guest === null ? 'guest_id' : 'actor_uid'))
			->andWhere($q->expr()->eq($guest === null ? 'actor_uid' : 'guest_id', $q->createNamedParameter($user ?? $guest)));
		$matches = QueryResult::rows($q->setMaxResults(2)->executeQuery());
		$status = $round['status'] === 'approved' ? 'completed' : 'submitted';
		if (count($matches) !== 1 || $matches[0]['actor_uid'] !== $user || $matches[0]['status'] !== $status) return null;
		return (int)$matches[0]['id'];
	}
}
