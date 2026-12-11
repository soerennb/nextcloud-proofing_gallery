<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\BackgroundJob;

use OCA\ProofingGallery\BackgroundJob\WarmGalleryPreviewJob;
use OCA\ProofingGallery\Service\PreviewWarmService;
use PHPUnit\Framework\TestCase;

final class WarmGalleryPreviewJobTest extends TestCase {
	public function testAnUnfinishedPhaseContinuesWhereItStopped(): void {
		self::assertSame(['galleryId' => 7, 'phase' => 'grid', 'offset' => 150], WarmGalleryPreviewJob::continuation(7, 'grid', 150));
		self::assertSame(['galleryId' => 7, 'phase' => 'lightbox', 'offset' => 40], WarmGalleryPreviewJob::continuation(7, 'lightbox', 40));
	}

	public function testTheGridIsFollowedByTheLightboxAndThenTheRunEnds(): void {
		self::assertSame(['galleryId' => 7, 'phase' => 'lightbox', 'offset' => 0], WarmGalleryPreviewJob::continuation(7, 'grid', null));
		self::assertNull(WarmGalleryPreviewJob::continuation(7, 'lightbox', null));
	}

	public function testWarmsTheSizesThePublicGalleryRequests(): void {
		// src/PublicApp.vue tilePreviewUrl, src/domain/publicLightboxSlide.ts and PublicLightboxFilmstrip.vue.
		self::assertSame([[900, 900, 'fit']], PreviewWarmService::MEDIA_SIZES['grid']);
		self::assertSame([[2400, 2400, 'fit'], [180, 140, 'cover']], PreviewWarmService::MEDIA_SIZES['lightbox']);
	}
}
