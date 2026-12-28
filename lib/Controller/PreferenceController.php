<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Controller;

use InvalidArgumentException;
use OCA\ProofingGallery\AppInfo\Application;
use OCA\ProofingGallery\Service\CapabilityPolicyService;
use OCA\ProofingGallery\Service\PreferenceReferenceService;
use OCA\ProofingGallery\Service\PolicyService;
use OCP\AppFramework\Controller;
use OCP\AppFramework\Http;
use OCP\AppFramework\Http\Attribute\ApiRoute;
use OCP\AppFramework\Http\Attribute\NoAdminRequired;
use OCP\AppFramework\Http\DataResponse;
use OCP\IRequest;
use OCP\IUserSession;
use OCA\ProofingGallery\Exception\FolderAccessException;
use OCA\ProofingGallery\Domain\ProjectCreationOptions;

final class PreferenceController extends Controller {
	public function __construct(
		IRequest $request,
		private IUserSession $userSession,
		private PreferenceReferenceService $preferences,
		private CapabilityPolicyService $capabilities,
		private PolicyService $policies,
	) {
		parent::__construct(Application::APP_ID, $request);
	}

	#[NoAdminRequired]
	#[ApiRoute(verb: 'GET', url: '/api/v1/user/preferences')]
	public function show(): DataResponse {
		$userId = $this->userId();
		return new DataResponse([
			'preferences' => $this->preferences->get($userId),
			'effectiveCapabilities' => $this->capabilities->effective(userId: $userId),
			'instanceMediaSort' => array_intersect_key($this->policies->galleryDefaults()['navigation'], array_flip(['sortBy', 'sortDirection'])),
			'instanceDefaultPurpose' => $this->policies->instanceSettings()['workflow']['defaultPurpose'],
			'projectCreationOptions' => ProjectCreationOptions::all(),
		]);
	}

	/** @param array<string, mixed> $preferences */
	#[NoAdminRequired]
	#[ApiRoute(verb: 'PUT', url: '/api/v1/user/preferences')]
	public function update(array $preferences): DataResponse {
		try {
			return new DataResponse(['preferences' => $this->preferences->save($this->userId(), $preferences)]);
		} catch (InvalidArgumentException|FolderAccessException $exception) {
			return new DataResponse(['message' => $exception->getMessage()], Http::STATUS_UNPROCESSABLE_ENTITY);
		}
	}

	private function userId(): string {
		$user = $this->userSession->getUser();
		if ($user === null) throw new \RuntimeException('Authenticated user required');
		return $user->getUID();
	}
}
