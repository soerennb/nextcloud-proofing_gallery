<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\NativeShareRollback;
use OCP\Files\Folder;
use OCP\Share\IManager;
use OCP\Share\IShare;
use PHPUnit\Framework\TestCase;
use Psr\Log\NullLogger;

final class NativeShareRollbackTest extends TestCase {
	public function testRestoresTheOriginalFieldsOnTheShareReturnedByNextcloud(): void {
		$source = $this->createStub(IShare::class);
		$target = $this->createMock(IShare::class);
		$folder = $this->createStub(Folder::class);
		$expiry = new \DateTime('2030-01-01');
		$fields = ['Node' => $folder, 'Label' => 'Original', 'Permissions' => 16, 'HideDownload' => true, 'Password' => null, 'ExpirationDate' => $expiry];
		foreach ($fields as $field => $value) {
			$source->method('get' . $field)->willReturn($value);
			$target->expects(self::once())->method('set' . $field)->with($value);
		}
		$manager = $this->createMock(IManager::class);
		$manager->expects(self::once())->method('updateShare')->with($target)->willReturn($target);
		$rollback = new NativeShareRollback($manager, new NullLogger());
		self::assertTrue($rollback->restore($target, $rollback->capture($source), new \RuntimeException()));
	}

	public function testDownloadRestoreDoesNotOverwriteOtherProperties(): void {
		$share = $this->createMock(IShare::class);
		foreach (['setPassword', 'setExpirationDate', 'setNode', 'setLabel', 'setPermissions'] as $method) {
			$share->expects(self::never())->method($method);
		}
		$share->expects(self::once())->method('setHideDownload')->with(false);
		$manager = $this->createMock(IManager::class);
		$manager->expects(self::once())->method('updateShare')->with($share)->willReturn($share);
		self::assertTrue((new NativeShareRollback($manager, new NullLogger()))->restore($share, ['hideDownload' => false], new \RuntimeException()));
	}
}
