<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Db\DerivativeIndex;
use OCA\ProofingGallery\Service\DerivativeCache;
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\Files\IAppData;
use OCP\Files\NotFoundException;
use OCP\Files\SimpleFS\ISimpleFile;
use OCP\Files\SimpleFS\ISimpleFolder;
use OCP\ICacheFactory;
use OCP\IMemcache;
use PHPUnit\Framework\TestCase;

final class DerivativeCacheTest extends TestCase {
	/** In-memory folder tree: path => [name => content]; folders are keys ending in '/'. */
	private array $tree = [];
	private int $now = 1_800_000_000;
	/** @var array<string, mixed> */
	private array $memcache = [];

	public function testStoresInPrefixShardsAndRendersOnlyOnMiss(): void {
		$index = new InMemoryDerivativeIndex();
		$cache = $this->cache($index);
		$key = str_repeat('ab', 32);
		$renders = 0;

		$first = $cache->remember('watermark', $key, 'webp', function () use (&$renders): string { $renders++; return 'image-bytes'; });
		$second = $cache->remember('watermark', $key, 'webp', function () use (&$renders): string { $renders++; return 'other'; });

		self::assertFalse($first['cached']);
		self::assertTrue($second['cached']);
		self::assertSame('image-bytes', $second['file']->getContent());
		self::assertSame(1, $renders);
		self::assertArrayHasKey('derivatives/watermark/ab/', $this->tree);
		self::assertSame(['watermark', $key, 'ab/' . $key . '.webp', 11], array_slice(array_values($index->entries[0]), 0, 4));
		self::assertSame(11, $cache->totalBytes());
	}

	public function testWaitsForTheConcurrentRenderInsteadOfRenderingAgain(): void {
		$index = new InMemoryDerivativeIndex();
		$cache = $this->cache($index);
		$key = str_repeat('cd', 32);
		// Another request holds the render lock and stores the derivative while this one waits.
		$this->memcache['render:watermark:' . $key] = 1;
		$other = $this->cache($index);
		$this->afterPoll = static function () use ($other, $key): void { $other->store('watermark', $key, 'webp', 'from-other-request'); };

		$result = $cache->remember('watermark', $key, 'webp', static fn (): string => throw new \LogicException('must not render twice'));

		self::assertTrue($result['cached']);
		self::assertSame('from-other-request', $result['file']->getContent());
	}

	public function testRendersItselfWhenTheLockHolderGaveUp(): void {
		$cache = $this->cache(new InMemoryDerivativeIndex());
		$key = str_repeat('ef', 32);
		$this->memcache['render:watermark:' . $key] = 1;
		$this->afterPoll = function () use ($key): void { unset($this->memcache['render:watermark:' . $key]); };

		$result = $cache->remember('watermark', $key, 'webp', static fn (): string => 'rendered-here');

		self::assertFalse($result['cached']);
		self::assertSame('rendered-here', $result['file']->getContent());
	}

	public function testForgetFilesRemovesOnlyDerivativesOfThoseFiles(): void {
		$index = new InMemoryDerivativeIndex();
		$cache = $this->cache($index);
		$cache->remember('watermark', str_repeat('11', 32), 'webp', static fn (): string => 'grid-of-7', null, 7);
		$cache->remember('web-jpeg', str_repeat('12', 32), 'jpg', static fn (): string => 'jpeg-of-7', null, 7);
		$cache->remember('watermark', str_repeat('13', 32), 'webp', static fn (): string => 'grid-of-8', null, 8);
		$cache->store('watermark', str_repeat('14', 32), 'webp', 'without-file');

		self::assertSame(2, $cache->forgetFiles([7]));
		self::assertSame(0, $cache->forgetFiles([7]));

		self::assertSame([8, null], array_column($index->entries, 'fileId'));
		self::assertNull($cache->find('watermark', str_repeat('11', 32), 'webp'));
		self::assertNull($cache->find('web-jpeg', str_repeat('12', 32), 'jpg'));
		self::assertSame('grid-of-8', $cache->find('watermark', str_repeat('13', 32), 'webp')?->getContent());
	}

	public function testCleanupDeletesOnlyUnusedDerivativesWithoutListingFolders(): void {
		$index = new InMemoryDerivativeIndex();
		$cache = $this->cache($index);
		$old = str_repeat('01', 32);
		$fresh = str_repeat('02', 32);
		$cache->store('web-jpeg', $old, 'jpg', 'old');
		$this->now += 10 * 86400;
		$cache->store('web-jpeg', $fresh, 'jpg', 'fresh');
		$this->listed = false;

		self::assertSame(1, $cache->cleanup($this->now - 86400, 1000));

		self::assertFalse($this->listed);
		self::assertArrayNotHasKey($old . '.jpg', $this->tree['derivatives/web-jpeg/01/']);
		self::assertArrayHasKey($fresh . '.jpg', $this->tree['derivatives/web-jpeg/02/']);
		self::assertCount(1, $index->entries);
	}

	public function testAHitKeepsADerivativeAlive(): void {
		$index = new InMemoryDerivativeIndex();
		$cache = $this->cache($index);
		$key = str_repeat('03', 32);
		$cache->store('watermark', $key, 'png', 'bytes');
		$this->now += 5 * 86400;
		$this->memcache = [];

		self::assertNotNull($cache->find('watermark', $key, 'png'));
		self::assertSame(0, $cache->cleanup($this->now - 86400, 1000));
	}

	public function testRateLimitAppliesOnlyToRendersAndReleasesTheLockWhenRefused(): void {
		$cache = $this->cache(new InMemoryDerivativeIndex());
		$key = str_repeat('04', 32);
		$admitted = 0;
		$refuse = static function (): void { throw new \RuntimeException('rate limited'); };
		try {
			$cache->remember('watermark', $key, 'webp', static fn (): string => 'never', $refuse);
			self::fail('The refusal must reach the caller');
		} catch (\RuntimeException $exception) {
			self::assertSame('rate limited', $exception->getMessage());
		}
		self::assertArrayNotHasKey('render:watermark:' . $key, $this->memcache);

		$cache->remember('watermark', $key, 'webp', static fn (): string => 'bytes', function () use (&$admitted): void { $admitted++; });
		$cache->remember('watermark', $key, 'webp', static fn (): string => 'bytes', function () use (&$admitted): void { $admitted++; });
		self::assertSame(1, $admitted, 'A cache hit must not count against the render limit');
	}

	public function testRejectsKeysThatCouldEscapeTheCacheFolder(): void {
		$this->expectException(\InvalidArgumentException::class);
		$this->cache(new InMemoryDerivativeIndex())->find('watermark', '../../etc/passwd', 'png');
	}

	private bool $listed = false;
	/** @var (\Closure(): void)|null */
	private ?\Closure $afterPoll = null;

	private function cache(DerivativeIndex $index): DerivativeCache {
		$appData = $this->createMock(IAppData::class);
		$appData->method('getFolder')->willReturnCallback(fn (string $name): ISimpleFolder => $this->folder('', $name, false));
		$appData->method('newFolder')->willReturnCallback(fn (string $name): ISimpleFolder => $this->folder('', $name, true));
		$memcache = $this->createMock(IMemcache::class);
		$memcache->method('get')->willReturnCallback(function (string $key) {
			if (str_starts_with($key, 'render:') && $this->afterPoll !== null) {
				$hook = $this->afterPoll;
				$this->afterPoll = null;
				$hook();
			}
			return $this->memcache[$key] ?? null;
		});
		$memcache->method('set')->willReturnCallback(function (string $key, $value): bool { $this->memcache[$key] = $value; return true; });
		$memcache->method('add')->willReturnCallback(function (string $key, $value): bool {
			if (isset($this->memcache[$key])) return false;
			$this->memcache[$key] = $value;
			return true;
		});
		$memcache->method('remove')->willReturnCallback(function (string $key): bool { unset($this->memcache[$key]); return true; });
		$caches = $this->createMock(ICacheFactory::class);
		$caches->method('isAvailable')->willReturn(true);
		$caches->method('createDistributed')->willReturn($memcache);
		$clock = $this->createMock(ITimeFactory::class);
		$clock->method('getTime')->willReturnCallback(fn (): int => $this->now);
		return new DerivativeCache($appData, $index, $caches, $clock);
	}

	private function folder(string $parent, string $name, bool $create): ISimpleFolder {
		$path = $parent . $name . '/';
		if (!isset($this->tree[$path])) {
			if (!$create) throw new NotFoundException($path);
			$this->tree[$path] = [];
		}
		$folder = $this->createMock(ISimpleFolder::class);
		$folder->method('getFolder')->willReturnCallback(fn (string $child): ISimpleFolder => $this->folder($path, $child, false));
		$folder->method('newFolder')->willReturnCallback(fn (string $child): ISimpleFolder => $this->folder($path, $child, true));
		$folder->method('getDirectoryListing')->willReturnCallback(function (): array { $this->listed = true; return []; });
		$folder->method('getFile')->willReturnCallback(function (string $file) use ($path): ISimpleFile {
			if (!array_key_exists($file, $this->tree[$path])) throw new NotFoundException($file);
			return $this->file($path, $file);
		});
		$folder->method('newFile')->willReturnCallback(function (string $file, $content = null) use ($path): ISimpleFile {
			$this->tree[$path][$file] = (string)$content;
			return $this->file($path, $file);
		});
		$folder->method('delete')->willReturnCallback(function () use ($path): void { unset($this->tree[$path]); });
		return $folder;
	}

	private function file(string $path, string $name): ISimpleFile {
		$file = $this->createMock(ISimpleFile::class);
		$file->method('getContent')->willReturnCallback(fn (): string => $this->tree[$path][$name]);
		$file->method('delete')->willReturnCallback(function () use ($path, $name): void { unset($this->tree[$path][$name]); });
		return $file;
	}
}
