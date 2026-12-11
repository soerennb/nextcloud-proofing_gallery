<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Public link views are counted per link and hour instead of one audit row per visit.
 * Every existing row stands for exactly one event, so the default of 1 keeps history exact.
 */
final class Version000152Date20261211 extends SimpleMigrationStep {
	/** @param array<string, mixed> $options */
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		if (!$schema->hasTable('proofing_share_audit')) return null;
		$table = $schema->getTable('proofing_share_audit');
		if ($table->hasColumn('hits')) return null;
		$table->addColumn('hits', Types::INTEGER, ['notnull' => true, 'unsigned' => true, 'default' => 1]);
		return $schema;
	}
}
