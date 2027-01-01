<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Http\OffloadedFileResponse;
use OCP\Files\File;
use OCP\IConfig;
use Psr\Log\LoggerInterface;

/**
 * Optional hand-over of originals to the web server, so that a long transfer does not hold a PHP worker.
 *
 * Callers check access first. Everything that is not a plain file below the data
 * directory returns null and is streamed by PHP.
 */
final class FileOffloadService {
	public const CONFIG_KEY = 'proofing_gallery.file_offload';
	/** The `internal` nginx location that maps to the data directory. */
	public const NGINX_LOCATION = '/proofing-gallery-data/';

	public function __construct(private IConfig $config, private LoggerInterface $logger) {
	}

	public function response(File $file, string $cacheControl, ?string $filename = null): ?OffloadedFileResponse {
		$mode = $this->config->getSystemValueString(self::CONFIG_KEY, '');
		if ($mode === '') return null;
		if (!in_array($mode, ['x-accel-redirect', 'x-sendfile'], true)) {
			$this->logger->warning('Unknown value for {key}; originals are streamed by PHP', ['key' => self::CONFIG_KEY]);
			return null;
		}
		try {
			$path = $this->localPath($file);
		} catch (\Throwable $exception) {
			$this->logger->debug('Original could not be handed to the web server', ['exception' => $exception]);
			return null;
		}
		if ($path === null) return null;
		[$root, $relative] = $path;
		return $mode === 'x-accel-redirect'
			? new OffloadedFileResponse('X-Accel-Redirect', self::NGINX_LOCATION . implode('/', array_map(rawurlencode(...), explode('/', $relative))), $file->getMimeType(), $cacheControl, $filename)
			// mod_xsendfile 0.12, the packaged release, opens the value as it is.
			: new OffloadedFileResponse('X-Sendfile', $root . '/' . $relative, $file->getMimeType(), $cacheControl, $filename);
	}

	/** @return array{string, string}|null data directory and the path below it */
	private function localPath(File $file): ?array {
		$storage = $file->getStorage();
		// An encrypted file stays encrypted after server-side encryption is turned off again.
		if (!$storage->isLocal() || $file->isEncrypted()) return null;
		// Opening through the storage applies the checks of wrappers such as file access control.
		$handle = $file->fopen('rb');
		if (!is_resource($handle)) return null;
		fclose($handle);
		$local = $storage->getLocalFile($file->getInternalPath());
		$path = is_string($local) ? realpath($local) : false;
		$dataDirectory = $this->config->getSystemValueString('datadirectory', '');
		$root = $dataDirectory === '' ? false : realpath($dataDirectory);
		if ($path === false || $root === false || !is_file($path) || !str_starts_with($path, $root . '/')) return null;
		if (preg_match('/[\x00-\x1f\x7f]/', $path) === 1) return null; // not representable in a header
		return [$root, substr($path, strlen($root) + 1)];
	}
}
