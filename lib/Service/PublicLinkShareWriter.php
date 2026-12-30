<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Dto\GallerySettings;
use OCA\ProofingGallery\Dto\PublicLinkConfiguration;
use OCP\Files\Folder;
use OCP\Share\IManager;
use OCP\Share\IShare;

final class PublicLinkShareWriter {
	public function __construct(
		private IManager $shares,
		private FolderService $folders,
		private CapabilityPolicyService $capabilities,
		private PublicLinkPolicyService $policies,
		private PublicShareRecoveryService $recovery,
	) {
	}

	/** The caller owns the gallery lock and the lifetime of the optional anchor. */
	public function write(Gallery $gallery, PublicLinkConfiguration $config, ?Folder $anchor, ?IShare $existing = null, ?string $previousToken = null): IShare {
		if ($config->allowedRoots !== [] && $anchor === null) throw new \LogicException('Multi-folder links require a native share anchor');
		$root = $this->folders->resolveFolder($gallery->getOwnerUid(), $gallery->getFolderId());
		$share = $existing ?? $this->shares->newShare();
		if ($existing === null) {
			$share->setShareType(IShare::TYPE_LINK);
			$share->setSharedBy($gallery->getOwnerUid());
			$share->setShareOwner($gallery->getOwnerUid());
		}
		$share->setNode($anchor ?? ($config->startPath === '' ? $root : $root->get($config->startPath)));
		$share->setLabel($this->recovery->label($gallery, $config->name));
		$share->setPermissions(NativeShareAccess::PERMISSIONS);
		$settings = GallerySettings::fromArray(json_decode($gallery->getSettings(), true, flags: JSON_THROW_ON_ERROR));
		$share->setHideDownload(!($this->capabilities->feature('downloads') && $this->policies->effectiveDownloadScope($settings, $config->policy)->allowsIndividual()));
		if ($existing === null || $config->password !== null) $share->setPassword($config->password === '' ? null : $config->password);
		$share->setExpirationDate($config->expiresAt);
		if ($existing !== null) return $this->shares->updateShare($share);
		return $previousToken === null ? $this->shares->createShare($share) : $this->recovery->create($share, $previousToken);
	}
}
