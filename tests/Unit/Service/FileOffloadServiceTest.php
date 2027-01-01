<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\FileOffloadService;
use OCP\AppFramework\Http\Response;
use OCP\Files\File;
use OCP\Files\Storage\IStorage;
use OCP\IConfig;
use PHPUnit\Framework\TestCase;
use Psr\Log\LoggerInterface;

final class FileOffloadServiceTest extends TestCase {
	private string $base;

	protected function setUp(): void {
		$this->base = sys_get_temp_dir() . '/pg-offload-' . bin2hex(random_bytes(6));
		mkdir($this->base . '/data/admin/files', 0700, true);
		mkdir($this->base . '/data-other', 0700);
		file_put_contents($this->base . '/data/admin/files/Größe 100%.jpg', 'inside');
		file_put_contents($this->base . '/data-other/outside.jpg', 'outside');
		symlink($this->base . '/data-other/outside.jpg', $this->base . '/data/admin/files/link.jpg');
	}

	protected function tearDown(): void {
		foreach (['/data/admin/files/link.jpg', '/data/admin/files/Größe 100%.jpg', '/data-other/outside.jpg'] as $file) unlink($this->base . $file);
		foreach (['/data/admin/files', '/data/admin', '/data', '/data-other', ''] as $directory) rmdir($this->base . $directory);
	}

	public function testStreamsByDefaultWithoutTouchingTheStorage(): void {
		$file = $this->createMock(File::class);
		$file->expects(self::never())->method('getStorage');
		self::assertNull($this->service('')->response($file, 'private, no-store'));
	}

	public function testUnknownModeStreamsAndWarns(): void {
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects(self::once())->method('warning');
		self::assertNull($this->service('nginx', $logger)->response($this->file('/data/admin/files/Größe 100%.jpg'), 'private, no-store'));
	}

	public function testNginxReceivesAnEncodedPathBelowTheInternalLocation(): void {
		$response = $this->service('x-accel-redirect')->response($this->file('/data/admin/files/Größe 100%.jpg'), 'private, no-store', 'Größe 100%.jpg');
		self::assertNotNull($response);
		$headers = $this->headers($response);
		self::assertSame('/proofing-gallery-data/admin/files/Gr%C3%B6%C3%9Fe%20100%25.jpg', $headers['X-Accel-Redirect']);
		self::assertSame('private, no-store', $headers['Cache-Control']);
		self::assertSame("attachment; filename=\"Gr-e-100-.jpg\"; filename*=UTF-8''Gr%C3%B6%C3%9Fe%20100%25.jpg", $headers['Content-Disposition']);
		foreach (['Content-Length', 'Content-Range', 'ETag'] as $header) self::assertArrayNotHasKey($header, $headers);
	}

	public function testApacheReceivesTheAbsolutePath(): void {
		$response = $this->service('x-sendfile')->response($this->file('/data/admin/files/Größe 100%.jpg'), 'private, max-age=3600');
		self::assertNotNull($response);
		self::assertSame(realpath($this->base) . '/data/admin/files/Größe 100%.jpg', $this->headers($response)['X-Sendfile']);
		self::assertArrayNotHasKey('Content-Disposition', $this->headers($response));
	}

	public function testEverythingButPlainLocalFilesIsStreamed(): void {
		$service = $this->service('x-accel-redirect');
		$inside = '/data/admin/files/Größe 100%.jpg';
		self::assertNull($service->response($this->file($inside, local: false), ''), 'external storage');
		self::assertNull($service->response($this->file($inside, encrypted: true), ''), 'encrypted file');
		self::assertNull($service->response($this->file($inside, readable: false), ''), 'file refused by a storage wrapper');
		self::assertNull($service->response($this->file('/data-other/outside.jpg'), ''), 'sibling directory with the same prefix');
		self::assertNull($service->response($this->file('/data/admin/files/link.jpg'), ''), 'symlink out of the data directory');
		self::assertNull($service->response($this->file('/data/admin/files/missing.jpg', readable: false), ''), 'missing file');
		file_put_contents($this->base . "/data/admin/files/line\nbreak.jpg", 'x');
		self::assertNull($this->service('x-sendfile')->response($this->file("/data/admin/files/line\nbreak.jpg"), ''), 'name that cannot be sent as a header');
		unlink($this->base . "/data/admin/files/line\nbreak.jpg");
		self::assertNull($this->service('x-accel-redirect', dataDirectory: '')->response($this->file($inside), ''), 'unknown data directory');
	}

	private function service(string $mode, ?LoggerInterface $logger = null, ?string $dataDirectory = null): FileOffloadService {
		$config = $this->createMock(IConfig::class);
		$config->method('getSystemValueString')->willReturnCallback(fn (string $key): string => match ($key) {
			FileOffloadService::CONFIG_KEY => $mode,
			'datadirectory' => $dataDirectory ?? $this->base . '/data',
			default => '',
		});
		return new FileOffloadService($config, $logger ?? $this->createMock(LoggerInterface::class));
	}

	private function file(string $path, bool $local = true, bool $encrypted = false, bool $readable = true): File {
		$storage = $this->createMock(IStorage::class);
		$storage->method('isLocal')->willReturn($local);
		$storage->method('getLocalFile')->willReturn($this->base . $path);
		$file = $this->createMock(File::class);
		$file->method('getStorage')->willReturn($storage);
		$file->method('isEncrypted')->willReturn($encrypted);
		$file->method('getInternalPath')->willReturn('files/photo.jpg');
		$file->method('getMimeType')->willReturn('image/jpeg');
		$file->method('fopen')->willReturnCallback(fn () => $readable ? fopen($this->base . $path, 'rb') : false);
		return $file;
	}

	/** @return array<string, string> */
	private function headers(Response $response): array {
		$property = new \ReflectionProperty(\OCP\AppFramework\Http\Response::class, 'headers');
		/** @var array<string, string> $headers */
		$headers = $property->getValue($response);
		return $headers;
	}
}
