<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Share;

use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Service\PublicGalleryDataService;
use OCA\ProofingGallery\Dto\PublicGalleryQuery;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Services\IInitialState;
use OCP\IURLGenerator;
use OCP\IUserSession;
use OCP\Share\IPublicShareTemplateProvider;
use OCP\Share\IShare;
use OCP\Util;

final class PublicShareTemplateProvider implements IPublicShareTemplateProvider {
	public function __construct(
		private IInitialState $initialState,
		private PublicGalleryDataService $galleryData,
		private IURLGenerator $urlGenerator,
		private \OCA\ProofingGallery\Service\PublicShareContextResolver $contexts,
		private \OCA\ProofingGallery\Service\ReviewWorkflowService $reviews,
		private IUserSession $userSession,
		private \OCA\ProofingGallery\Service\PublicStartupAssets $startupAssets,
		private \OCA\ProofingGallery\Service\PublicShareMetadataService $metadata,
		private \OCA\ProofingGallery\Service\GalleryArtworkService $artwork,
		private PublicUnavailablePage $unavailable,
		private \OCA\ProofingGallery\Service\PolicyService $policies,
	) {
	}

	public function shouldRespond(IShare $share): bool {
		return $this->contexts->isManagedShare($share);
	}

	public function renderPage(IShare $share, string $token, string $path): TemplateResponse {
		$context = $this->contexts->tryResolveShare($share);
		if ($context === null) {
			return $this->unavailable->render($token);
		}
		$gallery = $context->gallery;
		$user = $this->userSession->getUser();
		$initialPage = $this->galleryData->page($context, new PublicGalleryQuery(path: $path));
		$firstImage = null;
		foreach ($initialPage['items'] as $item) {
			if (!$item['folder'] && str_starts_with($item['mimeType'], 'image/')) {
				$firstImage = $item;
				break;
			}
		}
		$firstPaintImage = $firstImage === null ? null : $this->urlGenerator->linkToRouteAbsolute(
			'proofing_gallery.PublicGallery.preview',
			['token' => $token, 'fileId' => $firstImage['id'], 'x' => 900, 'y' => 900, 'mode' => 'fit', 'v' => $firstImage['etag'] ?: 'current'],
		);
		if ($firstPaintImage !== null) {
			Util::addHeader('link', [
				'rel' => 'preload',
				'as' => 'image',
				'href' => $firstPaintImage,
				'fetchpriority' => 'high',
			]);
		}
		$this->initialState->provideInitialState('public-gallery', [
			'id' => $gallery->getId(),
			'title' => $gallery->getTitle(),
			'deliveryMode' => $gallery->getDeliveryMode(),
			'settings' => $initialPage['gallery']['settings'],
			'effectiveCapabilities' => $initialPage['gallery']['effectiveCapabilities'],
			'token' => $token,
			'path' => $path,
			'initialPage' => $initialPage,
			'review' => $this->reviews->publicState($context->gallery, $context->link),
			'studioContact' => \OCA\ProofingGallery\Domain\StudioContact::href((string)$this->policies->instanceSettings()['branding']['contact']),
			'viewer' => $user === null ? null : [
				'displayName' => $user->getDisplayName(),
				'email' => $user->getEMailAddress(),
			],
		]);
		Util::addScript(Application::APP_ID, 'proofing_gallery-public');
		Util::addStyle(Application::APP_ID, 'proofing_gallery-public');
		foreach ($this->startupAssets->links() as $attributes) Util::addHeader('link', $attributes);
		$presentation = $context->settings->presentation;
		$tags = $this->metadata->headTags(
			$token,
			$gallery->getTitle(),
			$presentation->welcomeMessage,
			$presentation->instanceStudioName,
			$this->artwork->publicHeroFileId($context) !== null,
			$firstImage === null ? null : (int)$firstImage['id'],
			$presentation->theme,
		);
		foreach ($tags as [$tag, $attributes]) Util::addHeader($tag, $attributes);

		// The base layout keeps Nextcloud's own manifest, app banner and page chrome
		// out of the client's gallery; the app renders its complete interface itself.
		$response = new TemplateResponse(Application::APP_ID, 'public', [
			'lcpPreviewUrl' => $firstPaintImage,
			'title' => $gallery->getTitle(),
		], TemplateResponse::RENDER_AS_BASE);
		$response->addHeader('Cache-Control', 'private, no-store');
		if ($firstPaintImage !== null) {
			$response->addHeader('Link', sprintf('<%s>; rel=preload; as=image', $firstPaintImage));
		}
		return $response;
	}

}
