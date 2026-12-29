<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Controller;

use OCA\ProofingGallery\Controller\GalleryWorkflowController;
use OCA\ProofingGallery\Controller\PrivacyController;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** A browser following a plain link sends neither the OCS header nor a request token. */
final class DownloadLinkCsrfTest extends TestCase {
	/** @return iterable<string, array{class-string, string}> */
	public static function downloads(): iterable {
		yield 'owner selection export' => [GalleryWorkflowController::class, 'exportSelection'];
		yield 'gallery privacy export' => [PrivacyController::class, 'export'];
	}

	#[DataProvider('downloads')]
	public function testLinkedDownloadsAreReadOnlyAndNeedNoRequestToken(string $controller, string $action): void {
		$method = new \ReflectionMethod($controller, $action);
		self::assertCount(1, $method->getAttributes(NoCSRFRequired::class));
		self::assertSame('GET', $method->getAttributes(ApiRoute::class)[0]->getArguments()['verb']);
		self::assertSame([], $method->getAttributes(PublicPage::class));
	}
}
