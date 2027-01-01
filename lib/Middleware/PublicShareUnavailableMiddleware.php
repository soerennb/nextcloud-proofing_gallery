<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Middleware;

use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Db\PublicLinkMapper;
use OCA\ProofingGallery\Db\GalleryMapper;
use OCA\ProofingGallery\Share\PublicAccessPage;
use OCP\Share\IShare;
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

	public function __construct(
		private IRequest $request,
		private PublicLinkMapper $links,
		private PublicUnavailablePage $page,
		private CustomDomainService $domains,
		private GalleryMapper $galleries,
		private PublicAccessPage $accessPage,
	) {
	}

	/**
	 * @param Response<Http::STATUS_*, array<string, mixed>> $response
	 * @return Response<Http::STATUS_*, array<string, mixed>>
	 */
	#[\Override]
	public function afterController(Controller $controller, string $methodName, Response $response): Response {
		if (!is_a($controller, self::SHARE_CONTROLLER)) return $response;
		if (in_array($methodName, ['showAuthenticate', 'authenticate'], true) && $response instanceof TemplateResponse
			&& $response->getApp() === 'core' && $response->getTemplateName() === 'publicshareauth') {
			return $this->authentication($response);
		}
		if ($methodName !== 'showShare' || $response->getStatus() !== Http::STATUS_NOT_FOUND) {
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

	/**
	 * @param TemplateResponse<Http::STATUS_*, array<string, mixed>> $core
	 * @return TemplateResponse<covariant Http::STATUS_*, covariant array<string, mixed>>
	 */
	private function authentication(TemplateResponse $core): TemplateResponse {
		$params = $core->getParams();
		$share = $params['share'] ?? null;
		if (!$share instanceof IShare || $share->getShareType() !== IShare::TYPE_LINK || isset($params['identityOk'])) return $core;
		try {
			$link = $this->links->findByToken($share->getToken());
			if ($link->getCoreShareId() !== (int)$share->getId() || $link->getRevokedAt() !== null) return $core;
			$gallery = $this->galleries->find($link->getGalleryId());
			return $this->accessPage->render($core, $gallery, $link);
		} catch (\OCP\AppFramework\Db\DoesNotExistException|\OCP\AppFramework\Db\MultipleObjectsReturnedException) {
			return $core;
		}
	}
}
