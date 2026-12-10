<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

/** Read access to the photographer's culling state, keyed by owner and file. */
interface OwnerCullReader {
	/** @param list<int> $fileIds
	 * @return list<MediaCull>
	 */
	public function findMany(string $ownerUid, array $fileIds): array;
}
