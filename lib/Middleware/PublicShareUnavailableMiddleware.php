<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Middleware;

use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Db\PublicLinkMapper;
use OCA\ProofingGallery\Service\CustomDomainService;
use OCA\ProofingGallery\Share\PublicUnavailablePage;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Response;
use OCP\AppFramework\Http\TemplateResponse;
use OCP\AppFramework\Middleware;
use OCP\IRequest;

/**
 * Nextcloud deletes an expired link share when it is opened, and a deleted source folder takes its
 * share along, so the core answers such gallery links with its own "Share not found" page before
 * our share provider is asked. This global middleware swaps that page for the gallery's own, but
 * only for tokens that belong to a gallery link, or for any token on a photographer's verified own
 * domain, which serves nothing but client galleries; every other share keeps the core behaviour.
 */
final class PublicShareUnavailableMiddleware extends Middleware {
	private const SHARE_CONTROLLER = 'OCA\Files_Sharing\Controller\ShareController';

	public function __construct(private IRequest $request, private PublicLinkMapper $links, private PublicUnavailablePage $page, private CustomDomainService $domains) {
	}

	/**
	 * @param Response<Http::STATUS_*, array<string, mixed>> $response
	 * @return Response<Http::STATUS_*, array<string, mixed>>
	 */
	#[\Override]
	public function afterController(Controller $controller, string $methodName, Response $response): Response {
		if ($methodName !== 'showShare' || !is_a($controller, self::SHARE_CONTROLLER) || $response->getStatus() !== Http::STATUS_NOT_FOUND) {
			return $response;
		}
		// Our own provider already rendered the gallery's page.
		if ($response instanceof TemplateResponse && $response->getApp() === Application::APP_ID) {
			return $response;
		}
		$token = $this->request->getParam('token');
		if (!is_string($token) || $token === '') {
			return $response;
		}
		try {
			$this->links->findByToken($token);
		} catch (\Throwable) {
			$domain = $this->domains->resolve($this->request->getServerHost());
			return is_string($domain['token'] ?? null) ? $this->page->renderUnknown($domain['token']) : $response;
		}
		return $this->page->render($token, shareGone: true);
	}
}
