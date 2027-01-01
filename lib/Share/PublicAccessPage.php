<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Share;

use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Domain\GalleryStatus;
use OCA\ProofingGallery\Service\PublicUnavailableState;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\IURLGenerator;
use OCP\L10N\IFactory;

final class PublicAccessPage {
	public function __construct(private IFactory $languages, private IURLGenerator $urls) {
	}

	/**
	 * Only replace the form. Core owns credential checks, session state, throttling and redirects.
	 * @param TemplateResponse<Http::STATUS_*, array<string, mixed>> $core
	 * @return TemplateResponse<covariant Http::STATUS_*, covariant array<string, mixed>>
	 */
	public function render(TemplateResponse $core, Gallery $gallery, PublicLink $link): TemplateResponse {
		if ($core->getStatus() !== Http::STATUS_OK || $gallery->getStatus() !== GalleryStatus::Published->value
			|| $gallery->getArchivedAt() !== null || $link->getStatus() !== 'active') return $core;
		$state = PublicUnavailableState::describe($link, $gallery);
		$language = $state['language'] ?? $this->languages->findLanguage(Application::APP_ID);
		$response = new TemplateResponse(Application::APP_ID, 'public-access', [
			'title' => $gallery->getTitle(), 'theme' => $state['theme'], 'accent' => $state['accent'],
			'studio' => $state['studioName'], 'language' => $language,
			'labels' => $this->languages->get(Application::APP_ID, $language),
			'fonts' => PublicPageFonts::urls($this->urls),
			'failed' => $core->getParams()['wrongpw'] ?? false,
		], TemplateResponse::RENDER_AS_BASE);
		if ($core->getContentSecurityPolicy() !== null) $response->setContentSecurityPolicy($core->getContentSecurityPolicy());
		$response->setFeaturePolicy($core->getFeaturePolicy());
		if ($core->isThrottled()) $response->throttle($core->getThrottleMetadata());
		$response->addHeader('Cache-Control', 'private, no-store');
		$response->addHeader('X-Robots-Tag', 'noindex, nofollow');
		return $response;
	}
}
