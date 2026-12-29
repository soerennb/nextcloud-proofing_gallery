<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\SourceSharingRights;
use OCP\Constants;
use OCP\Files\Node;
use OCP\Files\Storage\ISharedStorage;
use OCP\Files\Storage\IStorage;
use OCP\Share\IAttributes;
use OCP\Share\IShare;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

final class SourceSharingRightsTest extends TestCase {
	public function testOwnFilesAreNotLimited(): void {
		$node = $this->createMock(Node::class);
		$node->method('getStorage')->willReturn($this->createMock(IStorage::class));
		self::assertTrue(SourceSharingRights::mayPublish($node));
		self::assertTrue(SourceSharingRights::mayDownload($node));
	}

	/** @return array<string, array{int, ?bool, bool, bool, bool}> */
	public static function receivedShares(): array {
		$read = Constants::PERMISSION_READ;
		$reshare = $read | Constants::PERMISSION_SHARE;
		return [
			'resharing allowed' => [$reshare, null, false, true, true],
			'download explicitly allowed' => [$reshare, true, false, true, true],
			'without resharing' => [$read, null, false, false, true],
			'view-only' => [$reshare, false, false, true, false],
			'hidden download' => [$reshare, null, true, true, false],
		];
	}

	#[DataProvider('receivedShares')]
	public function testReceivedSharesPassTheirLimitsOn(int $permissions, ?bool $download, bool $hideDownload, bool $mayPublish, bool $mayDownload): void {
		$attributes = $this->createMock(IAttributes::class);
		$attributes->method('getAttribute')->with('permissions', 'download')->willReturn($download);
		$share = $this->createMock(IShare::class);
		$share->method('getPermissions')->willReturn($permissions);
		$share->method('getAttributes')->willReturn($attributes);
		$share->method('getHideDownload')->willReturn($hideDownload);
		$storage = $this->createMock(ISharedStorage::class);
		$storage->method('instanceOfStorage')->with(ISharedStorage::class)->willReturn(true);
		$storage->method('getShare')->willReturn($share);
		$node = $this->createMock(Node::class);
		$node->method('getStorage')->willReturn($storage);
		self::assertSame($mayPublish, SourceSharingRights::mayPublish($node));
		self::assertSame($mayDownload, SourceSharingRights::mayDownload($node));
	}
}
