<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCA\ProofingGallery\Db\QueryResult;
use OCP\Constants;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\Server;
use OCP\Share\IShare;

/**
 * Keeps Nextcloud's own endpoints away from gallery links.
 *
 * A native link share with read permission serves its whole folder through public WebDAV, public
 * previews, share info and federation, none of which know the gallery's download scope, watermark,
 * rating minimum or hidden rejects. "Hide download" only changes the interface. Gallery links
 * therefore never carry read permission: Nextcloud still resolves the token, password and expiry
 * for the gallery page, and every file is served by this app's own checked routes.
 */
final class NativeShareAccess {
	/**
	 * Active links hold the share bit alone. It opens nothing, but Nextcloud hides shares without any
	 * permission from their owner, who could then no longer see or delete the link in Files.
	 */
	public const PERMISSIONS = Constants::PERMISSION_SHARE;
	/** Links of archived galleries and links without a valid folder. */
	public const SUSPENDED = 0;

	public function __construct(private IDBConnection $db) {
	}

	/**
	 * Hook for permission changes made outside the app, such as in the Files sharing sidebar.
	 *
	 * @param array<string, mixed> $parameters
	 */
	public static function permissionsUpdated(array $parameters): void {
		if ((int)($parameters['shareType'] ?? -1) !== IShare::TYPE_LINK || in_array((int)($parameters['permissions'] ?? 0), [self::PERMISSIONS, self::SUSPENDED], true)) return;
		Server::get(self::class)->close((int)($parameters['itemSource'] ?? 0));
	}

	/**
	 * Withdraws native access from gallery links, of one shared node or of all of them. It writes
	 * the column directly: the share manager refuses shares whose owner or folder is unavailable, and
	 * those must not become readable again once the owner or folder returns.
	 *
	 * @return int number of links that were still open
	 */
	public function close(?int $nodeId = null): int {
		$closed = 0;
		foreach ([
			['proofing_public_links', 'core_share_id', 'id'],
			['proofing_public_links', 'token', 'token'],
			['proofing_galleries', 'share_token', 'token'],
		] as [$table, $column, $shareColumn]) {
			$qb = $this->db->getQueryBuilder();
			$qb->select('s.id')->from('share', 's')
				->innerJoin('s', $table, 'g', $qb->expr()->eq('g.' . $column, 's.' . $shareColumn))
				->where($qb->expr()->eq('s.share_type', $qb->createNamedParameter(IShare::TYPE_LINK, IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->notIn('s.permissions', $qb->createNamedParameter([self::PERMISSIONS, self::SUSPENDED], IQueryBuilder::PARAM_INT_ARRAY)));
			if ($nodeId !== null) $qb->andWhere($qb->expr()->eq('s.file_source', $qb->createNamedParameter($nodeId, IQueryBuilder::PARAM_INT)));
			$ids = array_map('intval', QueryResult::column($qb->executeQuery()));
			foreach (array_chunk(array_values(array_unique($ids)), 500) as $chunk) {
				$update = $this->db->getQueryBuilder();
				$closed += $update->update('share')
					->set('permissions', $update->createNamedParameter(self::PERMISSIONS, IQueryBuilder::PARAM_INT))
					->where($update->expr()->in('id', $update->createNamedParameter($chunk, IQueryBuilder::PARAM_INT_ARRAY)))
					->executeStatement();
			}
		}
		return $closed;
	}
}
