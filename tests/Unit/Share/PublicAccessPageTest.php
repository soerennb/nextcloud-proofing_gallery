<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Share;

use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Share\PublicAccessPage;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\L10N\IFactory;
use PHPUnit\Framework\TestCase;

final class PublicAccessPageTest extends TestCase {
	public function testPreservesNativeFailureThrottleAndDoesNotExposeShare(): void {
		$gallery = new Gallery();
		$gallery->setStatus('published');
		$gallery->setSettings('{"publicLocale":"de"}');
		$link = new PublicLink();
		$link->setStatus('active');
		$link->setPublicLocale('en');
		$original = new TemplateResponse('core', 'publicshareauth', ['share' => new \stdClass(), 'wrongpw' => true]);
		$original->throttle(['action' => 'publicLinkAuth']);
		$page = new PublicAccessPage($this->createStub(IFactory::class), $this->createStub(\OCP\IURLGenerator::class));
		$response = $page->render($original, $gallery, $link);
		self::assertTrue($response->isThrottled());
		self::assertSame($original->getThrottleMetadata(), $response->getThrottleMetadata());
		self::assertTrue($response->getParams()['failed']);
		self::assertSame('en', $response->getParams()['language']);
		self::assertArrayNotHasKey('share', $response->getParams());
		$original->setStatus(429);
		self::assertSame($original, $page->render($original, $gallery, $link));
		$original->setStatus(200);
		$link->setStatus('revoked');
		self::assertSame($original, $page->render($original, $gallery, $link));
	}
}
