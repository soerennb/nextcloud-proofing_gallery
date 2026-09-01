<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Controller;

use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Exception\AuthorizationException;
use OCA\ProofingGallery\Exception\PolicyViolationException;
use OCA\ProofingGallery\Service\EventDeliveryService;
use OCA\ProofingGallery\Service\GalleryService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;
use OCP\IUserSession;

final class EventController extends Controller {
	public function __construct(IRequest $request, private GalleryService $galleries, private EventDeliveryService $events, private IUserSession $userSession) {
		parent::__construct(Application::APP_ID, $request);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/galleries/{id}/event')]
	public function show(int $id): DataResponse { return $this->respond(fn () => [...$this->events->preview($this->gallery($id)), ...$this->events->list($this->gallery($id))]); }

	/**
	 * @param list<string> $sharedRoots
	 * @param list<array<string, mixed>> $recipients
	 * @param array<string, mixed> $policy
	 */
	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/galleries/{id}/event/recipients')]
	public function create(int $id, array $sharedRoots = [], array $recipients = [], array $policy = [], ?string $expiresAt = null): DataResponse {
		return $this->respond(fn () => $this->events->create($this->gallery($id), $sharedRoots, $recipients, $policy, $expiresAt), Http::STATUS_CREATED);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'POST', url: '/api/v1/galleries/{id}/event/recipients/{recipientId}/invite')]
	public function invite(int $id, int $recipientId, string $message = ''): DataResponse { return $this->respond(fn () => $this->events->invite($this->gallery($id), $recipientId, $message)); }

	private function gallery(int $id): \OCA\ProofingGallery\Db\Gallery { return $this->galleries->get($this->userId(), $id); }

	private function userId(): string {
		$user = $this->userSession->getUser();
		if ($user === null) throw new AuthorizationException('Authentication required');
		return $user->getUID();
	}

	/** @param Http::STATUS_OK|Http::STATUS_CREATED $status */
	private function respond(callable $callback, int $status = Http::STATUS_OK): DataResponse {
		try { return new DataResponse($callback(), $status); }
		catch (DoesNotExistException|AuthorizationException) { return new DataResponse(['message' => 'Gallery not found'], Http::STATUS_NOT_FOUND); }
		catch (PolicyViolationException $exception) { return new DataResponse(['code' => $exception->policyCode, 'message' => $exception->getMessage()], Http::STATUS_FORBIDDEN); }
		catch (\InvalidArgumentException|\OCP\Files\NotFoundException $exception) { return new DataResponse(['message' => $exception->getMessage()], Http::STATUS_UNPROCESSABLE_ENTITY); }
	}
}
