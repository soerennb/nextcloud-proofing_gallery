<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

final class Version000158Date20261230 extends SimpleMigrationStep {
	/** @param array<string, mixed> $options */
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable('proofing_review_rounds');
		// Earlier versions rejected late submissions. Never infer a historical deadline from today's settings.
		if (!$table->hasColumn('submitted_due_date')) {
			$table->addColumn('submitted_due_date', Types::STRING, ['length' => 10, 'notnull' => false]);
		}
		return $schema;
	}
}
