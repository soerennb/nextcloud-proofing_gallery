<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

/**
 * Size and last use of every cached derivative, so cleanup and status read a bounded
 * index instead of listing the cache folders.
 */
interface DerivativeIndex {
	/** Records a stored derivative and the file it was rendered from; an existing entry for the same key is kept. */
	public function record(string $kind, string $key, string $path, int $size, int $now, ?int $fileId = null): void;

	/** Marks a derivative as used now when its recorded use is older than $staleBefore. */
	public function touch(string $kind, string $key, int $now, int $staleBefore): void;

	/** @return list<array{id: int, kind: string, path: string}> derivatives unused since $before, oldest first */
	public function unusedSince(int $before, int $limit): array;

	/**
	 * @param list<int> $fileIds
	 * @return list<array{id: int, kind: string, path: string}> derivatives rendered from these files
	 */
	public function forFiles(array $fileIds, int $limit): array;

	/** @param list<int> $ids */
	public function delete(array $ids): int;

	public function totalBytes(): int;
}
