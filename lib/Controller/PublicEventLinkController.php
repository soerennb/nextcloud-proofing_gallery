<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Controller;

use OCA\ProofingGallery\Service\EventLinkRequestService;
use OCA\ProofingGallery\Service\PublicShareContextResolver;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\AnonRateLimit;
use OCP\AppFramework\Http\Attribute\FrontpageRoute;
use OCP\AppFramework\Http\Attribute\NoCSRFRequired;
use OCP\AppFramework\Http\Attribute\PublicPage;
use OCP\AppFramework\Http\JSONResponse;
use OCP\IRequest;
use OCP\ISession;
use OCP\Mail\IMailer;

final class PublicEventLinkController extends ResolvedPublicShareController {
	public function __construct(
		IRequest $request,
		ISession $session,
		PublicShareContextResolver $contextResolver,
		private EventLinkRequestService $requests,
		private IMailer $mailer,
	) {
		parent::__construct($request, $session, $contextResolver);
	}

	/** Every well-formed address gets the same answer, whether or not it was invited. */
	#[PublicPage]
	#[NoCSRFRequired]
	#[AnonRateLimit(limit: 5, period: 3600)]
	#[FrontpageRoute(verb: 'POST', url: '/public/{token}/event-link-request')]
	public function request(string $email = ''): JSONResponse {
		$email = trim($email);
		if ($email === '' || mb_strlen($email) > 254 || !$this->mailer->validateMailAddress($email)) {
			return new JSONResponse(['code' => 'invalid_email', 'message' => 'Enter a valid email address'], Http::STATUS_UNPROCESSABLE_ENTITY);
		}
		$context = $this->publicContext();
		try {
			$this->requests->request($context->gallery, $context->link, $email);
		} catch (\DomainException) {
			return new JSONResponse(['message' => 'Not found'], Http::STATUS_NOT_FOUND);
		}
		return new JSONResponse(['status' => 'requested'], Http::STATUS_ACCEPTED);
	}
}
