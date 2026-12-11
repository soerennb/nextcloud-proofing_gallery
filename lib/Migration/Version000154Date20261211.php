<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Records which Nextcloud file a cached derivative was rendered from, so deleting a file or
 * a gallery can remove its derivatives instead of waiting for the retention cleanup.
 * Existing entries keep no file id and expire through the retention cleanup as before.
 */
final class Version000154Date20261211 extends SimpleMigrationStep {
	/** @param array<string, mixed> $options */
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		if (!$schema->hasTable('proofing_derivatives')) return null;
		$table = $schema->getTable('proofing_derivatives');
		if ($table->hasColumn('file_id')) return null;
		$table->addColumn('file_id', Types::BIGINT, ['notnull' => false, 'unsigned' => true, 'default' => null]);
		$table->addIndex(['file_id'], 'proof_deriv_file');
		return $schema;
	}
}
