<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Share;

use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Service\PublicUnavailableState;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\IURLGenerator;
use OCP\L10N\IFactory;
use OCP\Util;

/** Renders the branded page for a gallery link that cannot be shown, without Nextcloud chrome or account upsell. */
final class PublicUnavailablePage {
	public function __construct(private PublicUnavailableState $states, private IFactory $l10nFactory, private IURLGenerator $urls) {
	}

	public function render(string $token, bool $shareGone = false): TemplateResponse {
		return $this->respond($this->states->forToken($token, $shareGone));
	}

	/**
	 * An unknown token on a photographer's own domain: the domain's gallery lends its look, but not its
	 * title, because the visitor may have mistyped a link to any gallery.
	 */
	public function renderUnknown(string $brandingToken): TemplateResponse {
		return $this->respond(['reason' => 'ended', 'title' => null] + $this->states->forToken($brandingToken));
	}

	/**
	 * The page speaks in the gallery's own type: the serif of its state titles and the sans of its text.
	 * The bundle writes these Latin subsets under fixed names, so the page needs no Vite manifest.
	 *
	 * @return array{serif: string, serifExt: string, sans: string, sansExt: string}
	 */
	private function fonts(): array {
		$url = fn (string $file): string => $this->urls->linkTo(Application::APP_ID, 'css/fonts/' . $file);
		return [
			'serif' => $url('newsreader-latin-wght-normal.woff2'),
			'serifExt' => $url('newsreader-latin-ext-wght-normal.woff2'),
			'sans' => $url('geist-latin-wght-normal.woff2'),
			'sansExt' => $url('geist-latin-ext-wght-normal.woff2'),
		];
	}

	/** @param array{reason: string, title: ?string, studioName: string, accent: string, theme: string, language: ?string, contactHref: ?string} $state */
	private function respond(array $state): TemplateResponse {
		$l10n = $this->l10nFactory->get(Application::APP_ID, $state['language'] ?? $this->l10nFactory->findLanguage(Application::APP_ID));
		$response = new TemplateResponse(Application::APP_ID, 'public-unavailable', $state + ['l' => $l10n, 'fonts' => $this->fonts()], TemplateResponse::RENDER_AS_BASE, Http::STATUS_NOT_FOUND);
		$response->addHeader('Cache-Control', 'private, no-store');
		Util::addHeader('meta', ['name' => 'robots', 'content' => 'noindex, nofollow']);
		return $response;
	}
}
