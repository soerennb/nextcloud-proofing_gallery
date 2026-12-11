<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\DerivativeIndex;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\NotPermittedException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\ICacheFactory;
use OCP\IMemcache;

/**
 * Content-addressed cache for derived images (watermarked previews, web JPEG downloads).
 *
 * Files live in 256 subfolders per kind, chosen by the first two hex digits of the key, so no
 * folder grows with the whole cache. An index records size and last use: cleanup removes what
 * was not used within the retention period without listing folders, and the status page sums
 * sizes in SQL. Concurrent misses for one key render once; the other requests wait for it.
 */
final class DerivativeCache {
	/** Folders of the flat cache layout before 0.14.1; removed by the background cleanup. */
	public const LEGACY_FOLDERS = ['watermarked-previews', 'web-jpeg-downloads'];
	private const ROOT = 'derivatives';
	/** Use is recorded at most once per day and derivative, so cache hits rarely write. */
	private const USE_INTERVAL = 86400;
	private const RENDER_LOCK_SECONDS = 120;
	private const WAIT_MICROSECONDS = 20_000_000;
	private const POLL_MICROSECONDS = 100_000;

	/** @var array<string, ISimpleFolder> */
	private array $folders = [];
	private ?IMemcache $memcache = null;
	private bool $memcacheResolved = false;

	public function __construct(
		private IAppData $appData,
		private DerivativeIndex $index,
		private ICacheFactory $caches,
		private ITimeFactory $clock,
	) {
	}

	/**
	 * Returns the cached derivative, or renders, stores and returns it.
	 *
	 * @param callable(): string $render
	 * @param (\Closure(): void)|null $beforeRender runs only when this request renders; may throw to refuse
	 * @param int|null $fileId the Nextcloud file the derivative is rendered from, so its deletion can remove it
	 * @return array{file: ISimpleFile, cached: bool}
	 */
	public function remember(string $kind, string $key, string $extension, callable $render, ?\Closure $beforeRender = null, ?int $fileId = null): array {
		$cached = $this->find($kind, $key, $extension);
		if ($cached !== null) return ['file' => $cached, 'cached' => true];

		$lock = $this->memcache();
		$lockKey = 'render:' . $kind . ':' . $key;
		$owner = $lock === null || $lock->add($lockKey, 1, self::RENDER_LOCK_SECONDS);
		if (!$owner) {
			$waited = 0;
			while ($waited < self::WAIT_MICROSECONDS) {
				usleep(self::POLL_MICROSECONDS);
				$waited += self::POLL_MICROSECONDS;
				$cached = $this->file($kind, $key, $extension);
				if ($cached !== null) return ['file' => $cached, 'cached' => true];
				// The other request finished without storing (it failed): render here instead.
				if ($lock->get($lockKey) === null) break;
			}
		}
		try {
			if ($beforeRender !== null) $beforeRender();
			return ['file' => $this->store($kind, $key, $extension, $render(), $fileId), 'cached' => false];
		} finally {
			if ($owner && $lock !== null) $lock->remove($lockKey);
		}
	}

	public function find(string $kind, string $key, string $extension): ?ISimpleFile {
		$file = $this->file($kind, $key, $extension);
		if ($file !== null) $this->markUsed($kind, $key);
		return $file;
	}

	public function store(string $kind, string $key, string $extension, string $content, ?int $fileId = null): ISimpleFile {
		[$shard, $name] = $this->location($kind, $key, $extension);
		$folder = $this->folder($kind, $shard, true) ?? throw new \RuntimeException('Derivative cache folder unavailable');
		// Index first: an entry whose file write fails is removed by cleanup, while a file
		// without an entry could never be found by cleanup.
		$this->index->record($kind, $key, $shard . '/' . $name, strlen($content), $this->clock->getTime(), $fileId);
		try {
			return $folder->newFile($name, $content);
		} catch (NotPermittedException) {
			// A concurrent request stored the same content-addressed derivative.
			return $folder->getFile($name);
		}
	}

	/** Deletes up to $limit derivatives that were not used since $before. */
	public function cleanup(int $before, int $limit): int {
		return $this->deleteEntries($this->index->unusedSince($before, $limit));
	}

	/**
	 * Deletes up to $limit derivatives rendered from these files; returns how many were removed.
	 *
	 * @param list<int> $fileIds
	 */
	public function forgetFiles(array $fileIds, int $limit = 1000): int {
		return $this->deleteEntries($this->index->forFiles($fileIds, $limit));
	}

	/** @param list<array{id: int, kind: string, path: string}> $entries */
	private function deleteEntries(array $entries): int {
		foreach ($entries as $entry) {
			$parts = explode('/', $entry['path'], 2);
			if (count($parts) !== 2) continue;
			try {
				$this->folder($entry['kind'], $parts[0], false)?->getFile($parts[1])->delete();
			} catch (NotFoundException) {
			}
		}
		return $this->index->delete(array_column($entries, 'id'));
	}

	/** Removes the flat cache folders of earlier versions; returns how many existed. */
	public function removeLegacyFolders(): int {
		$removed = 0;
		foreach (self::LEGACY_FOLDERS as $name) {
			try {
				$this->appData->getFolder($name)->delete();
				$removed++;
			} catch (NotFoundException) {
			}
		}
		return $removed;
	}

	public function totalBytes(): int {
		return $this->index->totalBytes();
	}

	private function file(string $kind, string $key, string $extension): ?ISimpleFile {
		[$shard, $name] = $this->location($kind, $key, $extension);
		try {
			return $this->folder($kind, $shard, false)?->getFile($name);
		} catch (NotFoundException) {
			return null;
		}
	}

	private function markUsed(string $kind, string $key): void {
		$cache = $this->memcache();
		$marker = 'used:' . $kind . ':' . $key;
		if ($cache !== null && $cache->get($marker) !== null) return;
		$now = $this->clock->getTime();
		$this->index->touch($kind, $key, $now, $now - self::USE_INTERVAL);
		$cache?->set($marker, 1, self::USE_INTERVAL);
	}

	/** @return array{string, string} shard folder and file name */
	private function location(string $kind, string $key, string $extension): array {
		if (preg_match('/^[a-z-]{1,16}$/', $kind) !== 1 || preg_match('/^[0-9a-f]{64}$/', $key) !== 1 || preg_match('/^[a-z]{2,4}$/', $extension) !== 1) {
			throw new \InvalidArgumentException('Invalid derivative cache key');
		}
		return [substr($key, 0, 2), $key . '.' . $extension];
	}

	private function folder(string $kind, string $shard, bool $create): ?ISimpleFolder {
		$path = $kind . '/' . $shard;
		if (isset($this->folders[$path])) return $this->folders[$path];
		$folder = $this->child(null, self::ROOT, $create);
		$folder = $folder === null ? null : $this->child($folder, $kind, $create);
		$folder = $folder === null ? null : $this->child($folder, $shard, $create);
		if ($folder !== null) $this->folders[$path] = $folder;
		return $folder;
	}

	private function child(?ISimpleFolder $parent, string $name, bool $create): ?ISimpleFolder {
		try {
			return $parent === null ? $this->appData->getFolder($name) : $parent->getFolder($name);
		} catch (NotFoundException) {
			if (!$create) return null;
		}
		try {
			return $parent === null ? $this->appData->newFolder($name) : $parent->newFolder($name);
		} catch (NotPermittedException) {
			// Created concurrently.
			return $parent === null ? $this->appData->getFolder($name) : $parent->getFolder($name);
		}
	}

	private function memcache(): ?IMemcache {
		if (!$this->memcacheResolved) {
			$this->memcacheResolved = true;
			$cache = $this->caches->isAvailable() ? $this->caches->createDistributed('proofing_gallery_derivatives') : null;
			$this->memcache = $cache instanceof IMemcache ? $cache : null;
		}
		return $this->memcache;
	}
}
