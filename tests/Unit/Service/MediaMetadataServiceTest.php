<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use InvalidArgumentException;
use OCA\ProofingGallery\Service\EmbeddedMetadataExtractor;
use OCA\ProofingGallery\Service\MediaMetadataService;
use OCA\ProofingGallery\Service\PolicyService;
use OCP\Files\File;
use OCP\FilesMetadata\IFilesMetadataManager;
use OCP\FilesMetadata\Model\IFilesMetadata;
use OCP\IConfig;
use PHPUnit\Framework\TestCase;

final class MediaMetadataServiceTest extends TestCase {
	public function testEditableFieldsRoundTripThroughAdobeCompatibleXmp(): void {
		$service = $this->service();
		$document = $this->invoke($service, 'newXmpDocument');
		$this->invoke($service, 'applyEditableFields', $document, [
			'title' => 'Final portrait',
			'description' => 'Client-approved crop',
			'creator' => 'Studio Example',
			'copyright' => '© Studio Example',
			'keywords' => ['Portrait', 'Approved'],
			'rating' => 5,
			'label' => 'Green',
		]);

		$xml = $document->saveXML();
		self::assertIsString($xml);
		$loaded = $this->invoke($service, 'loadXmp', $xml);
		self::assertSame([
			'title' => 'Final portrait',
			'description' => 'Client-approved crop',
			'creator' => 'Studio Example',
			'copyright' => '© Studio Example',
			'keywords' => ['Portrait', 'Approved'],
			'rating' => 5,
			'label' => 'Green',
		], $this->invoke($service, 'readXmpValues', $loaded));
	}

	public function testProofingExportUsesStandardAndAppNamespacesWithoutDroppingUnknownData(): void {
		$service = $this->service();
		$fixture = file_get_contents(__DIR__ . '/../../Fixtures/xmp/adobe-existing.xmp');
		self::assertIsString($fixture);
		$document = $this->invoke($service, 'loadXmp', $fixture);

		$this->invoke($service, 'applyProofingFields', $document, 7, 'München & Co', 'selection-1', 'Finals', 3, 'Green');
		$this->invoke($service, 'applyProofingFields', $document, 7, 'München & Co', 'selection-2', 'Approved', 4, 'Blue');
		$xml = $document->saveXML();

		self::assertIsString($xml);
		self::assertStringContainsString('xmp:Rating="5"', $xml);
		self::assertStringContainsString('xmp:Label="Blue"', $xml);
		self::assertStringContainsString('Proofing|München &amp; Co|Approved', $xml);
		self::assertStringContainsString('pg:GalleryId="7"', $xml);
		self::assertStringContainsString('pg:SelectionId="selection-2"', $xml);
		self::assertStringContainsString('pg:LikeCount="4"', $xml);
		self::assertStringNotContainsString('Previous delivery', $xml);
		self::assertStringContainsString('People|Portrait', $xml);
		self::assertStringNotContainsString('selection-1', $xml);
		self::assertStringContainsString('archive:AssetId="asset-42"', $xml);
		self::assertSame(1, substr_count($xml, '>Proofing<'));
		self::assertStringContainsString('>Portrait<', $xml);
	}

	public function testCanonicalCullingRoundTripsWithoutDroppingAdobeOrUnknownNamespaces(): void {
		$service = $this->service();
		$fixture = file_get_contents(__DIR__ . '/../../Fixtures/xmp/adobe-existing.xmp');
		self::assertIsString($fixture);
		$document = $this->invoke($service, 'loadXmp', $fixture);
		$this->invoke($service, 'applyCullingFields', $document, ['rating' => 4, 'color' => 'purple', 'pick' => 'pick']);
		$xml = $document->saveXML();
		self::assertIsString($xml);

		self::assertSame(
			['rating' => 4, 'color' => 'purple', 'pick' => 'pick'],
			$this->invoke($service, 'readCullingDocument', $this->invoke($service, 'loadXmp', $xml)),
		);
		self::assertStringContainsString('xmp:Rating="4"', $xml);
		self::assertStringContainsString('xmp:Label="Purple"', $xml);
		self::assertStringContainsString('pg:PickState="pick"', $xml);
		self::assertStringContainsString('archive:AssetId="asset-42"', $xml);
	}

	public function testLightroomRejectRatingImportsAsCanonicalReject(): void {
		$service = $this->service();
		$document = $this->invoke($service, 'newXmpDocument');
		$xpath = new \DOMXPath($document);
		$xpath->registerNamespace('rdf', 'http://www.w3.org/1999/02/22-rdf-syntax-ns#');
		$description = $xpath->query('//rdf:Description')->item(0);
		self::assertInstanceOf(\DOMElement::class, $description);
		$description->setAttributeNS('http://ns.adobe.com/xap/1.0/', 'xmp:Rating', '-1');

		self::assertSame(
			['rating' => 0, 'color' => 'none', 'pick' => 'reject'],
			$this->invoke($service, 'readCullingDocument', $document),
		);
	}

	public function testXmpParserRejectsDoctypeDeclarations(): void {
		$this->expectException(InvalidArgumentException::class);
		$this->invoke($this->service(), 'loadXmp', '<!DOCTYPE x [<!ENTITY leak SYSTEM "file:///etc/passwd">]><x>&leak;</x>');
	}

	public function testPublicProjectionCannotExposeGpsEvenWhenRequested(): void {
		$file = $this->createMock(File::class);
		$file->method('getId')->willReturn(42);
		$file->method('getEtag')->willReturn('source-etag');
		$stored = $this->createMock(IFilesMetadata::class);
		$stored->method('hasKey')->willReturn(true);
		$stored->method('getEtag')->willReturn('source-etag');
		$stored->method('getArray')->willReturn([
			'camera' => 'Example Camera',
			'gps' => ['latitude' => 52.52, 'longitude' => 13.405],
		]);
		$manager = $this->createMock(IFilesMetadataManager::class);
		$manager->method('getMetadata')->willReturn($stored);
		$policies = new PolicyService($this->createMock(IConfig::class));
		$service = new MediaMetadataService($manager, $policies, new EmbeddedMetadataExtractor($policies), $this->createMock(\OCP\EventDispatcher\IEventDispatcher::class));

		self::assertSame(
			['state' => 'ready', 'camera' => 'Example Camera'],
			$service->publicSummary($file, ['camera', 'gps']),
		);
	}

	public function testPageSummariesReadMetadataOnceAndCheckSidecarsInOneLookup(): void {
		$ready = $this->pageFile(1, 'ready.jpg', 'etag-1');
		$changedSidecar = $this->pageFile(2, 'changed.jpg', 'etag-2');
		$staleSource = $this->pageFile(3, 'stale.jpg', 'etag-3');
		$unindexed = $this->pageFile(4, 'new.jpg', 'etag-4');
		$manager = $this->createMock(IFilesMetadataManager::class);
		$manager->expects(self::once())->method('getMetadataForFiles')->with([1, 2, 3, 4])->willReturn([
			1 => $this->storedDetails('etag-1', ['capturedAt' => 100, 'width' => 6000, 'height' => 4000, 'sidecar' => ['etag' => 'xmp-1']]),
			2 => $this->storedDetails('etag-2', ['capturedAt' => 200, 'sidecar' => ['etag' => 'xmp-old']]),
			3 => $this->storedDetails('etag-before-edit', ['capturedAt' => 300]),
		]);
		$manager->expects(self::never())->method('getMetadata');
		$sidecars = $this->createMock(\OCA\ProofingGallery\Db\SidecarEtagReader::class);
		$sidecars->expects(self::once())->method('etags')->with(7, [10, 10], ['ready.xmp', 'changed.xmp'])
			->willReturn(['10/ready.xmp' => 'xmp-1', '10/changed.xmp' => 'xmp-new']);
		$policies = new PolicyService($this->createMock(IConfig::class));
		$service = new MediaMetadataService($manager, $policies, new EmbeddedMetadataExtractor($policies), $this->createMock(\OCP\EventDispatcher\IEventDispatcher::class), new \OCA\ProofingGallery\Service\XmpDocument(), $sidecars);

		$items = $service->publicItems([$ready, $changedSidecar, $staleSource, $unindexed], ['capturedAt']);

		self::assertSame([1, 2, 3, 4], array_keys($items));
		self::assertSame(['metadata' => ['state' => 'ready', 'capturedAt' => 100], 'geometry' => ['width' => 6000, 'height' => 4000]], $items[1]);
		// A changed sidecar or a changed photo waits for re-indexing, exactly like summary().
		self::assertSame(['state' => 'pending'], $items[2]['metadata']);
		self::assertSame(['state' => 'pending'], $items[3]['metadata']);
		self::assertSame(['state' => 'pending'], $items[4]['metadata']);
	}

	private function pageFile(int $id, string $name, string $etag): File {
		$cache = $this->createMock(\OCP\Files\Cache\ICache::class);
		$cache->method('getNumericStorageId')->willReturn(7);
		$storage = $this->createMock(\OCP\Files\Storage\IStorage::class);
		$storage->method('getCache')->willReturn($cache);
		$file = $this->createMock(File::class);
		$file->method('getId')->willReturn($id);
		$file->method('getName')->willReturn($name);
		$file->method('getEtag')->willReturn($etag);
		$file->method('getParentId')->willReturn(10);
		$file->method('getStorage')->willReturn($storage);
		$file->expects(self::never())->method('getParent');
		return $file;
	}

	/** @param array<string, mixed> $details */
	private function storedDetails(string $etag, array $details): IFilesMetadata {
		$stored = $this->createMock(IFilesMetadata::class);
		$stored->method('hasKey')->willReturn(true);
		$stored->method('getEtag')->willReturn($etag);
		$stored->method('getArray')->willReturn($details);
		return $stored;
	}

	public function testGpsCoordinatesAreNormalizedFromExifFractions(): void {
		$extractor = new EmbeddedMetadataExtractor(new PolicyService($this->createMock(IConfig::class)));
		$method = new \ReflectionMethod($extractor, 'gps');
				$gps = $method->invoke($extractor, [
			'gpslatitude' => ['52/1', '31/1', '12/1'],
			'gpslatituderef' => 'N',
			'gpslongitude' => ['13/1', '24/1', '18/1'],
			'gpslongituderef' => 'E',
		]);

		self::assertSame(['latitude' => 52.52, 'longitude' => 13.405], $gps);
	}

	private function service(): \OCA\ProofingGallery\Service\XmpDocument {
		return new \OCA\ProofingGallery\Service\XmpDocument();
	}

	private function invoke(\OCA\ProofingGallery\Service\XmpDocument $service, string $method, mixed ...$arguments): mixed {
		return $service->{$method}(...$arguments);
	}
}
