<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Share;

use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Service\PublicUnavailableState;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\L10N\IFactory;
use OCP\Util;

/** Renders the branded page for a gallery link that cannot be shown, without Nextcloud chrome or account upsell. */
final class PublicUnavailablePage {
	public function __construct(private PublicUnavailableState $states, private IFactory $l10nFactory) {
	}

	public function render(string $token, bool $shareGone = false): TemplateResponse {
		$state = $this->states->forToken($token, $shareGone);
		$l10n = $this->l10nFactory->get(Application::APP_ID, $state['language'] ?? $this->l10nFactory->findLanguage(Application::APP_ID));
		$response = new TemplateResponse(Application::APP_ID, 'public-unavailable', $state + ['l' => $l10n], TemplateResponse::RENDER_AS_BASE, Http::STATUS_NOT_FOUND);
		$response->addHeader('Cache-Control', 'private, no-store');
		Util::addHeader('meta', ['name' => 'robots', 'content' => 'noindex, nofollow']);
		return $response;
	}
}
