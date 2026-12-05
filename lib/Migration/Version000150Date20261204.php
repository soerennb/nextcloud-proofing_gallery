<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Migration;

use Closure;
use OCP\DB\ISchemaWrapper;
use OCP\DB\Types;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

final class Version000150Date20261204 extends SimpleMigrationStep {
	/** @param array<string, mixed> $options */
	public function changeSchema(IOutput $output, Closure $schemaClosure, array $options): ISchemaWrapper {
		$schema = $schemaClosure();
		$table = $schema->getTable('proofing_uploads');
		if (!$table->hasColumn('public_link_id')) {
			$table->addColumn('public_link_id', Types::BIGINT, ['notnull' => false, 'unsigned' => true]);
		}
		if (!$table->hasIndex('proof_upload_link_page')) {
			$table->addIndex(['gallery_id', 'public_link_id', 'status', 'id'], 'proof_upload_link_page');
		}
		return $schema;
	}
}
