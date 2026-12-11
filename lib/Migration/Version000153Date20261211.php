<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Index of cached derivatives (watermarked previews, web JPEG downloads). Cleanup selects
 * entries unused since the retention cutoff instead of listing every cached file. The
 * flat legacy cache folders are removed by the background cleanup, not during upgrade.
 */
final class Version000153Date20261211 extends SimpleMigrationStep {
	/** @param array<string, mixed> $options */
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ?ISchemaWrapper {
		/** @var ISchemaWrapper $schema */
		$schema = $schemaClosure();
		if ($schema->hasTable('proofing_derivatives')) return null;
		$table = $schema->createTable('proofing_derivatives');
		$table->addColumn('id', Types::BIGINT, ['autoincrement' => true, 'notnull' => true, 'unsigned' => true]);
		$table->addColumn('kind', Types::STRING, ['length' => 16, 'notnull' => true]);
		$table->addColumn('cache_key', Types::STRING, ['length' => 64, 'notnull' => true]);
		$table->addColumn('path', Types::STRING, ['length' => 96, 'notnull' => true]);
		$table->addColumn('size', Types::BIGINT, ['notnull' => true, 'unsigned' => true, 'default' => 0]);
		$table->addColumn('created_at', Types::BIGINT, ['notnull' => true, 'unsigned' => true]);
		$table->addColumn('used_at', Types::BIGINT, ['notnull' => true, 'unsigned' => true]);
		$table->setPrimaryKey(['id']);
		$table->addUniqueIndex(['kind', 'cache_key'], 'proof_deriv_key');
		$table->addIndex(['used_at', 'id'], 'proof_deriv_used');
		return $schema;
	}
}
