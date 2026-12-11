<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Db\DerivativeIndex;

final class InMemoryDerivativeIndex implements DerivativeIndex {
	/** @var list<array{kind: string, key: string, path: string, size: int, id: int, used: int, fileId: ?int}> */
	public array $entries = [];
	private int $nextId = 1;

	public function record(string $kind, string $key, string $path, int $size, int $now, ?int $fileId = null): void {
		foreach ($this->entries as $entry) if ($entry['kind'] === $kind && $entry['key'] === $key) return;
		$this->entries[] = ['kind' => $kind, 'key' => $key, 'path' => $path, 'size' => $size, 'id' => $this->nextId++, 'used' => $now, 'fileId' => $fileId];
	}

	public function touch(string $kind, string $key, int $now, int $staleBefore): void {
		foreach ($this->entries as &$entry) if ($entry['kind'] === $kind && $entry['key'] === $key && $entry['used'] < $staleBefore) $entry['used'] = $now;
	}

	public function unusedSince(int $before, int $limit): array {
		$rows = array_values(array_filter($this->entries, static fn (array $entry): bool => $entry['used'] < $before));
		return array_map(static fn (array $entry): array => ['id' => $entry['id'], 'kind' => $entry['kind'], 'path' => $entry['path']], array_slice($rows, 0, $limit));
	}

	public function forFiles(array $fileIds, int $limit): array {
		$rows = array_values(array_filter($this->entries, static fn (array $entry): bool => $entry['fileId'] !== null && in_array($entry['fileId'], $fileIds, true)));
		return array_map(static fn (array $entry): array => ['id' => $entry['id'], 'kind' => $entry['kind'], 'path' => $entry['path']], array_slice($rows, 0, $limit));
	}

	public function delete(array $ids): int {
		$before = count($this->entries);
		$this->entries = array_values(array_filter($this->entries, static fn (array $entry): bool => !in_array($entry['id'], $ids, true)));
		return $before - count($this->entries);
	}

	public function totalBytes(): int {
		return array_sum(array_column($this->entries, 'size'));
	}
}
