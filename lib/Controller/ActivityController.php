<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Controller;

use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Exception\AuthorizationException;
use OCA\ProofingGallery\Service\ActivityService;
use OCA\ProofingGallery\Service\GalleryService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Db\DoesNotExistException;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;
use OCP\IUserSession;

final class ActivityController extends Controller {
	public function __construct(
		IRequest $request,
		private GalleryService $galleries,
		private ActivityService $activity,
		private \OCA\ProofingGallery\Service\ScopedCursorCodec $cursors,
		private IUserSession $userSession,
		private \OCA\ProofingGallery\Db\MediaIndexMapper $mediaIndex,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v2/galleries/{galleryId}/activity')]
	public function page(int $galleryId, int $limit = 50, ?string $cursor = null, string $type = ''): DataResponse {
		try {
			$gallery = $this->galleries->view($this->userId(), $galleryId);
			return new DataResponse($this->withFileNames($gallery->getId(), $this->activity->page($gallery, $limit, $cursor, $type, $this->cursors)));
		} catch (DoesNotExistException|AuthorizationException) {
			return new DataResponse(['message' => 'Gallery not found'], Http::STATUS_NOT_FOUND);
		} catch (\InvalidArgumentException $exception) {
			return new DataResponse(['message' => $exception->getMessage()], Http::STATUS_UNPROCESSABLE_ENTITY);
		}
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/galleries/{galleryId}/activity')]
	public function index(int $galleryId, int $cursor = 0, string $type = ''): DataResponse {
		try {
			return new DataResponse($this->activity->list(
				$this->galleries->view($this->userId(), $galleryId),
				$cursor,
				$type,
			));
		} catch (DoesNotExistException|AuthorizationException) {
			return new DataResponse(['message' => 'Gallery not found'], Http::STATUS_NOT_FOUND);
		}
	}

	private function userId(): string {
		$user = $this->userSession->getUser();
		if ($user === null) {
			throw new \RuntimeException('Authenticated user required');
		}
		return $user->getUID();
	}

	/**
	 * Names the photo an event is about, so the feed can say which one was liked or commented.
	 *
	 * @param array{items: list<array<string, mixed>>, total: int, nextCursor: ?string} $page
	 * @return array{items: list<array<string, mixed>>, total: int, nextCursor: ?string}
	 */
	private function withFileNames(int $galleryId, array $page): array {
		$fileIds = [];
		foreach ($page['items'] as $item) {
			$fileId = is_array($item['payload'] ?? null) ? ($item['payload']['fileId'] ?? null) : null;
			if (is_int($fileId) && $fileId > 0) $fileIds[$fileId] = $fileId;
		}
		$names = $this->mediaIndex->names($galleryId, array_values($fileIds));
		foreach ($page['items'] as &$item) {
			$fileId = is_array($item['payload'] ?? null) ? ($item['payload']['fileId'] ?? null) : null;
			$item['fileName'] = is_int($fileId) ? ($names[$fileId] ?? null) : null;
		}
		unset($item);
		return $page;
	}
}
