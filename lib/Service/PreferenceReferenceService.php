<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\PresetMapper;
use OCP\AppFramework\Db\DoesNotExistException;

/**
 * Saved preferences can outlive the folder and the design preset they point to.
 */
final class PreferenceReferenceService {
	public function __construct(
		private UserPreferenceService $preferences,
		private FolderService $folders,
		private PresetMapper $presets,
	) {
	}

	/**
	 * The saved preferences without references that no longer exist.
	 *
	 * @return array<string, mixed>
	 */
	public function get(string $userId): array {
		$preferences = $this->preferences->get($userId);
		$preferences['parentFolder'] = $this->folders->readableParentFolder($userId, $preferences['parentFolder']);
		if (!$this->presetExists($userId, $preferences['designPresetId'])) $preferences['designPresetId'] = null;
		return $preferences;
	}

	/**
	 * Clears references that disappeared since they were saved, and rejects newly chosen ones that do not exist.
	 *
	 * @param array<string, mixed> $patch
	 * @return array<string, mixed>
	 */
	public function save(string $userId, array $patch): array {
		$saved = $this->preferences->get($userId);
		if (is_array($patch['parentFolder'] ?? null)) {
			$folderId = (int)($patch['parentFolder']['id'] ?? 0);
			if ($folderId > 0 && $folderId === (int)($saved['parentFolder']['id'] ?? 0)) {
				if ($this->folders->readableParentFolder($userId, $patch['parentFolder']) === null) $patch['parentFolder'] = null;
			} else {
				$this->folders->resolveFolder($userId, $folderId);
			}
		}
		if (($patch['designPresetId'] ?? null) !== null && !$this->presetExists($userId, $patch['designPresetId'])) {
			if ((int)$patch['designPresetId'] !== (int)$saved['designPresetId']) throw new \InvalidArgumentException('Design preset was not found');
			$patch['designPresetId'] = null;
		}
		return $this->preferences->save($userId, $patch);
	}

	private function presetExists(string $userId, mixed $presetId): bool {
		if ($presetId === null) return false;
		try {
			$this->presets->findOwned((int)$presetId, $userId);
			return true;
		} catch (DoesNotExistException) {
			return false;
		}
	}
}
