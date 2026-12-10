<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Migration;

use Closure;
use OCA\ProofingGallery\Db\QueryResult;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IConfig;
use OCP\IDBConnection;
use OCP\Migration\IOutput;
use OCP\Migration\SimpleMigrationStep;

/**
 * Hide culling rejects from clients by default. The previous `false` was never
 * offered in the interface and had no effect, so no stored value is a choice.
 */
final class Version000151Date20261210 extends SimpleMigrationStep {
	public function __construct(private IDBConnection $db, private IConfig $config) {
	}

	/** @param array<string, mixed> $options */
	public function postSchemaChange(IOutput $output, Closure $schemaClosure, array $options): void {
		foreach (['proofing_galleries', 'proofing_presets'] as $table) {
			$after = 0;
			do {
				$qb = $this->db->getQueryBuilder();
				$rows = QueryResult::rows($qb->select('id', 'settings')->from($table)
					->where($qb->expr()->gt('id', $qb->createNamedParameter($after, IQueryBuilder::PARAM_INT)))
					->orderBy('id', 'ASC')->setMaxResults(200)->executeQuery());
				foreach ($rows as $row) {
					$after = (int)$row['id'];
					$settings = self::hidingRejects((string)$row['settings']);
					if ($settings === null) continue;
					$update = $this->db->getQueryBuilder();
					$update->update($table)->set('settings', $update->createNamedParameter($settings))
						->where($update->expr()->eq('id', $update->createNamedParameter($after, IQueryBuilder::PARAM_INT)))->executeStatement();
				}
			} while (count($rows) === 200);
		}
		$defaults = self::hidingRejects($this->config->getAppValue('proofing_gallery', 'galleryDefaults', ''));
		if ($defaults !== null) $this->config->setAppValue('proofing_gallery', 'galleryDefaults', $defaults);
	}

	/** Returns the updated JSON, or null when the value needs no change or is not a settings object. */
	private static function hidingRejects(string $json): ?string {
		try {
			$settings = json_decode($json, true, flags: JSON_THROW_ON_ERROR);
		} catch (\JsonException) {
			return null;
		}
		if (!is_array($settings) || $settings === []) return null;
		$security = is_array($settings['security'] ?? null) ? $settings['security'] : [];
		if (($security['hideRejectedInPresentation'] ?? null) === true) return null;
		$security['hideRejectedInPresentation'] = true;
		$settings['security'] = $security;
		return json_encode($settings, JSON_THROW_ON_ERROR);
	}
}
