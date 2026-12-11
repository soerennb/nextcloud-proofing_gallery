<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Db\QueryResult;
use OCP\App\IAppManager;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\Files\Folder;
use OCP\Files\IRootFolder;
use OCP\IDBConnection;
use OCP\IUserManager;

/**
 * Decides whether deleting a gallery may also move its source folder to the owner's
 * Nextcloud trash, and does so. The folder is offered only when nothing else can lose
 * files by it: the owner owns it, it is not their home or a mount root, the trash is
 * enabled, and no other gallery or collection uses it, a folder inside it, or a parent.
 */
class GallerySourceFolder {
	public const REASON_NOT_FOLDER = 'not_folder';
	public const REASON_MISSING = 'missing';
	public const REASON_NOT_OWNED = 'not_owned';
	public const REASON_PROTECTED = 'protected';
	public const REASON_IN_USE = 'in_use';
	public const REASON_NO_TRASH = 'no_trash';

	public function __construct(
		private IRootFolder $rootFolder,
		private IDBConnection $db,
		private IAppManager $apps,
		private IUserManager $users,
	) {
	}

	/** @return array{available: bool, reason: ?string, path: ?string, bytes: int} */
	public function inspect(Gallery $gallery): array {
		try {
			$folder = $this->deletableFolder($gallery);
			return ['available' => true, 'reason' => null, 'path' => $this->displayPath($gallery, $folder), 'bytes' => (int)$folder->getSize()];
		} catch (SourceFolderUnavailable $exception) {
			return ['available' => false, 'reason' => $exception->reason, 'path' => $exception->path, 'bytes' => 0];
		}
	}

	/**
	 * Moves the source folder to the owner's trash; returns its path as the owner saw it.
	 *
	 * @throws SourceFolderUnavailable when the folder may not, or can no longer, be deleted
	 */
	public function moveToTrash(Gallery $gallery): string {
		$folder = $this->deletableFolder($gallery);
		$path = $this->displayPath($gallery, $folder);
		$folder->delete();
		return $path;
	}

	private function deletableFolder(Gallery $gallery): Folder {
		if ($gallery->getSourceType() !== 'folder') throw new SourceFolderUnavailable(self::REASON_NOT_FOLDER);
		$owner = $gallery->getOwnerUid();
		$user = $this->users->get($owner);
		if ($user === null) throw new SourceFolderUnavailable(self::REASON_MISSING);
		$userFolder = $this->rootFolder->getUserFolder($owner);
		$node = $userFolder->getFirstNodeById($gallery->getFolderId());
		if (!$node instanceof Folder) throw new SourceFolderUnavailable(self::REASON_MISSING);
		$path = $userFolder->getRelativePath($node->getPath()) ?? '';
		if ($node->getOwner()?->getUID() !== $owner) throw new SourceFolderUnavailable(self::REASON_NOT_OWNED, $path);
		if ($node->getPath() === $userFolder->getPath() || rtrim($node->getMountPoint()->getMountPoint(), '/') === rtrim($node->getPath(), '/') || !$node->isDeletable()) {
			throw new SourceFolderUnavailable(self::REASON_PROTECTED, $path);
		}
		if (!$this->apps->isEnabledForUser('files_trashbin', $user)) throw new SourceFolderUnavailable(self::REASON_NO_TRASH, $path);
		if ($this->usedElsewhere($gallery, $node, $userFolder)) throw new SourceFolderUnavailable(self::REASON_IN_USE, $path);
		return $node;
	}

	private function displayPath(Gallery $gallery, Folder $folder): string {
		return $this->rootFolder->getUserFolder($gallery->getOwnerUid())->getRelativePath($folder->getPath()) ?? $folder->getName();
	}

	/** Another gallery on this folder, a parent or a subfolder, or a collection with files inside. */
	private function usedElsewhere(Gallery $gallery, Folder $folder, Folder $userFolder): bool {
		$galleryId = (int)$gallery->getId();
		$storage = $folder->getStorage()->getCache()->getNumericStorageId();
		$inside = $this->db->escapeLikeParameter($folder->getInternalPath()) . '/%';
		$ancestors = [(int)$folder->getId()];
		$node = $folder;
		while ($node->getPath() !== $userFolder->getPath()) {
			try {
				$node = $node->getParent();
			} catch (\Throwable) {
				break;
			}
			$ancestors[] = (int)$node->getId();
		}

		$qb = $this->db->getQueryBuilder();
		$qb->select('g.id')->from('proofing_galleries', 'g')
			->where($qb->expr()->neq('g.id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('g.source_type', $qb->createNamedParameter('folder')))
			->andWhere($qb->expr()->in('g.folder_id', $qb->createNamedParameter($ancestors, IQueryBuilder::PARAM_INT_ARRAY)))
			->setMaxResults(1);
		if (QueryResult::firstRow($qb->executeQuery()) !== false) return true;

		$qb = $this->db->getQueryBuilder();
		$qb->select('g.id')->from('proofing_galleries', 'g')
			->innerJoin('g', 'filecache', 'f', $qb->expr()->eq('f.fileid', 'g.folder_id'))
			->where($qb->expr()->neq('g.id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('g.source_type', $qb->createNamedParameter('folder')))
			->andWhere($qb->expr()->eq('f.storage', $qb->createNamedParameter($storage, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->like('f.path', $qb->createNamedParameter($inside)))
			->setMaxResults(1);
		$qb->hintShardKey('storage', $storage);
		if (QueryResult::firstRow($qb->executeQuery()) !== false) return true;

		$qb = $this->db->getQueryBuilder();
		$qb->select('i.file_id')->from('proofing_collection_items', 'i')
			->innerJoin('i', 'filecache', 'f', $qb->expr()->eq('f.fileid', 'i.file_id'))
			->where($qb->expr()->neq('i.collection_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('f.storage', $qb->createNamedParameter($storage, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->like('f.path', $qb->createNamedParameter($inside)))
			->setMaxResults(1);
		$qb->hintShardKey('storage', $storage);
		return QueryResult::firstRow($qb->executeQuery()) !== false;
	}
}
