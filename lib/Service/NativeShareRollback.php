<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\AppInfo\Application;
use OCP\Share\IManager;
use OCP\Share\IShare;
use Psr\Log\LoggerInterface;

/** @phpstan-type Snapshot array{node:\OCP\Files\Node,label:string,permissions:int,hideDownload:bool,password:?string,expiration:?\DateTime} */
final class NativeShareRollback {
	public function __construct(private IManager $shares, private LoggerInterface $logger) {
	}

	/** @return Snapshot */
	public function capture(IShare $share): array {
		return [
			'node' => $share->getNode(),
			'label' => (string)$share->getLabel(),
			'permissions' => (int)$share->getPermissions(),
			'hideDownload' => $share->getHideDownload(),
			'password' => $share->getPassword(),
			'expiration' => $share->getExpirationDate(),
		];
	}

	/** @param Snapshot|array{hideDownload:bool} $snapshot */
	public function restore(IShare $share, array $snapshot, \Throwable $original): bool {
		try {
			// A download-only operation must leave other settings untouched.
			if (isset($snapshot['node'])) {
				$share->setNode($snapshot['node']);
				$share->setLabel($snapshot['label']);
				$share->setPermissions($snapshot['permissions']);
				$share->setPassword($snapshot['password']);
				$share->setExpirationDate($snapshot['expiration']);
			}
			$share->setHideDownload($snapshot['hideDownload']);
			$this->shares->updateShare($share);
			return true;
		} catch (\Throwable $failure) {
			$this->logger->error('Failed to restore a public share', [
				'app' => Application::APP_ID, 'exception' => $failure, 'originalException' => $original,
			]);
			return false;
		}
	}
}
