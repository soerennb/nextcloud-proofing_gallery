<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

final class EventWaveRepository {
	public function __construct(private IDBConnection $db) {
	}

	/**
	 * @param array{sharedRoots: list<array{folderId: int, path: string}>, policy: array<string, mixed>, expiresAt: ?string, releaseAt: ?int, sendInvitations: bool} $wave
	 * @param list<array{setupKey: ?string, folderId: int, folderPath: string, groupRoots: list<array{folderId: int, path: string, name: string}>, name: string, emailCipher: ?string, locale: ?string, pinCipher: ?string}> $recipients
	 */
	public function create(int $galleryId, string $status, array $wave, array $recipients, int $now, ?string $requestKey = null): int {
		$this->db->beginTransaction();
		try {
			$qb = $this->db->getQueryBuilder();
			$qb->insert('proofing_event_waves')->values([
				'gallery_id' => $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT),
				'request_key' => $qb->createNamedParameter($requestKey),
				'status' => $qb->createNamedParameter($status),
				'shared_roots' => $qb->createNamedParameter(json_encode(array_column($wave['sharedRoots'], 'path'), JSON_THROW_ON_ERROR)),
				'policy' => $qb->createNamedParameter(json_encode($wave['policy'], JSON_THROW_ON_ERROR)),
				'expires_at' => $qb->createNamedParameter($wave['expiresAt']),
				'release_at' => $qb->createNamedParameter($wave['releaseAt'], IQueryBuilder::PARAM_INT),
				'send_invitations' => $qb->createNamedParameter($wave['sendInvitations'], IQueryBuilder::PARAM_BOOL),
				'total_count' => $qb->createNamedParameter(count($recipients), IQueryBuilder::PARAM_INT),
				'processed_count' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
				'failed_count' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
				'created_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				'updated_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
			])->executeStatement();
			$waveId = (int)$this->db->lastInsertId('proofing_event_waves');
			foreach ($wave['sharedRoots'] as $sharedRoot) $this->insertRoot($waveId, null, $sharedRoot['folderId'], $sharedRoot['path'], 'shared', null, $now);
			foreach ($recipients as $recipient) {
				$qb = $this->db->getQueryBuilder();
				$qb->insert('proofing_event_recipients')->values([
					'gallery_id' => $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT),
					'setup_key' => $qb->createNamedParameter($recipient['setupKey']),
					'public_link_id' => $qb->createNamedParameter(null, IQueryBuilder::PARAM_INT),
					'folder_id' => $qb->createNamedParameter($recipient['folderId'], IQueryBuilder::PARAM_INT),
					'folder_path' => $qb->createNamedParameter($recipient['folderPath']),
					'group_roots' => $qb->createNamedParameter(json_encode(array_column($recipient['groupRoots'], 'path'), JSON_THROW_ON_ERROR)),
					'display_name' => $qb->createNamedParameter($recipient['name']),
					'email_cipher' => $qb->createNamedParameter($recipient['emailCipher']),
					'locale' => $qb->createNamedParameter($recipient['locale']),
					'delivery_status' => $qb->createNamedParameter('draft'),
					'invited_at' => $qb->createNamedParameter(null, IQueryBuilder::PARAM_INT),
					'wave_id' => $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT),
					'pin_cipher' => $qb->createNamedParameter($recipient['pinCipher']),
					'publication_status' => $qb->createNamedParameter('draft'),
					'invitation_status' => $qb->createNamedParameter($wave['sendInvitations'] ? 'pending' : 'not_requested'),
					'error_code' => $qb->createNamedParameter(null),
					'attempts' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
					'created_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
					'updated_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
				])->executeStatement();
				$recipientId = (int)$this->db->lastInsertId('proofing_event_recipients');
				$this->insertRoot($waveId, $recipientId, $recipient['folderId'], $recipient['folderPath'], 'private', null, $now);
				foreach ($recipient['groupRoots'] as $groupRoot) $this->insertRoot($waveId, $recipientId, $groupRoot['folderId'], $groupRoot['path'], 'group', $groupRoot['name'], $now);
			}
			$this->db->commit();
			return $waveId;
		} catch (\Throwable $exception) {
			$this->db->rollBack();
			throw $exception;
		}
	}

	/** @return array<string, mixed>|false */
	public function findByRequestKey(int $galleryId, string $requestKey): array|false {
		$qb = $this->db->getQueryBuilder();
		return QueryResult::firstRow($qb->select('*')->from('proofing_event_waves')
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('request_key', $qb->createNamedParameter($requestKey)))->executeQuery());
	}

	/** @return list<array<string, mixed>> */
	public function roots(int $waveId, ?int $recipientId, string $role): array {
		$qb = $this->db->getQueryBuilder();
		$query = $qb->select('*')->from('proofing_event_roots')
			->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('role', $qb->createNamedParameter($role)));
		$query->andWhere($recipientId === null ? $qb->expr()->isNull('recipient_id') : $qb->expr()->eq('recipient_id', $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)));
		return QueryResult::rows($query->orderBy('id', 'ASC')->executeQuery());
	}

	private function insertRoot(int $waveId, ?int $recipientId, int $folderId, string $path, string $role, ?string $groupName, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->insert('proofing_event_roots')->values([
			'wave_id' => $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT), 'recipient_id' => $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT),
			'folder_id' => $qb->createNamedParameter($folderId, IQueryBuilder::PARAM_INT), 'path_snapshot' => $qb->createNamedParameter($path),
			'role' => $qb->createNamedParameter($role), 'group_name' => $qb->createNamedParameter($groupName),
			'created_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
		])->executeStatement();
	}

	/** @return array<string, mixed>|false */
	public function find(int $waveId): array|false {
		$qb = $this->db->getQueryBuilder();
		return QueryResult::firstRow($qb->select('*')->from('proofing_event_waves')
			->where($qb->expr()->eq('id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))->executeQuery());
	}

	/** @return list<array<string, mixed>> */
	public function gallery(int $galleryId): array {
		$qb = $this->db->getQueryBuilder();
		return QueryResult::rows($qb->select('*')->from('proofing_event_waves')
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->orderBy('created_at', 'DESC')->executeQuery());
	}

	public function reserved(int $galleryId): int {
		$qb = $this->db->getQueryBuilder();
		return (int)QueryResult::value($qb->select($qb->func()->count())->from('proofing_event_recipients', 'r')
			->innerJoin('r', 'proofing_event_waves', 'w', $qb->expr()->eq('w.id', 'r.wave_id'))
			->where($qb->expr()->eq('r.gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->in('w.status', $qb->createNamedParameter(['draft', 'scheduled', 'releasing'], IQueryBuilder::PARAM_STR_ARRAY)))
			->andWhere($qb->expr()->neq('r.publication_status', $qb->createNamedParameter('published')))->executeQuery());
	}

	/** @return array{total: int, draft: int, published: int, invited: int, failed: int, revoked: int} */
	public function recipientSummary(int $galleryId): array {
		$qb = $this->db->getQueryBuilder();
		$rows = QueryResult::rows($qb->select('delivery_status', $qb->func()->count('*', 'amount'))->from('proofing_event_recipients')
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->groupBy('delivery_status')->executeQuery());
		$summary = ['total' => 0, 'draft' => 0, 'published' => 0, 'invited' => 0, 'failed' => 0, 'revoked' => 0];
		foreach ($rows as $row) {
			$status = (string)$row['delivery_status'];
			$amount = (int)$row['amount'];
			$summary['total'] += $amount;
			if (array_key_exists($status, $summary)) $summary[$status] = $amount;
		}
		return $summary;
	}

	/** @return list<int> */
	public function stalledWaveIds(int $now, int $limit = 100): array {
		$qb = $this->db->getQueryBuilder();
		return array_map('intval', QueryResult::column($qb->select('w.id')->from('proofing_event_waves', 'w')
			->innerJoin('w', 'proofing_galleries', 'g', $qb->expr()->eq('g.id', 'w.gallery_id'))
			->where($qb->expr()->orX(
				$qb->expr()->andX($qb->expr()->eq('w.status', $qb->createNamedParameter('scheduled')), $qb->expr()->lte('w.release_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))),
				$qb->expr()->andX($qb->expr()->eq('w.status', $qb->createNamedParameter('releasing')), $qb->expr()->lte('w.updated_at', $qb->createNamedParameter($now - 300, IQueryBuilder::PARAM_INT))),
			))->orderBy('w.updated_at', 'ASC')->setMaxResults($limit)->executeQuery()));
	}

	/** Reconcile a durable link receipt before recovering an expired worker. */
	private function recoverClaims(int $waveId, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$rows = QueryResult::rows($qb->select('id', 'claim_token', 'public_link_id', 'attempts')->from('proofing_event_recipients')
			->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('publication_status', $qb->createNamedParameter('publishing')))
			->andWhere($qb->expr()->orX($qb->expr()->isNull('claim_until'), $qb->expr()->lte('claim_until', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))))
			->setMaxResults(100)->executeQuery());
		foreach ($rows as $row) {
			$status = $row['public_link_id'] !== null ? 'published' : ((int)$row['attempts'] >= 5 ? 'failed' : 'draft');
			$update = $this->db->getQueryBuilder();
			$update->update('proofing_event_recipients')->set('publication_status', $update->createNamedParameter($status))
				->set('delivery_status', $update->createNamedParameter($status))
				->set('claim_token', $update->createNamedParameter(null))->set('claim_until', $update->createNamedParameter(null))
				->set('error_code', $update->createNamedParameter($status === 'failed' ? 'claim_recovery_exhausted' : null))
				->set('updated_at', $update->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($update->expr()->eq('id', $update->createNamedParameter((int)$row['id'], IQueryBuilder::PARAM_INT)))
				->andWhere($row['claim_token'] === null ? $update->expr()->isNull('claim_token') : $update->expr()->eq('claim_token', $update->createNamedParameter($row['claim_token'])))
				->andWhere($update->expr()->eq('publication_status', $update->createNamedParameter('publishing')))->executeStatement();
		}
	}

	/** @return list<array<string, mixed>> */
	public function claim(int $waveId, int $limit, int $now): array {
		$this->recoverClaims($waveId, $now);
		$qb = $this->db->getQueryBuilder();
		$rows = QueryResult::rows($qb->select('*')->from('proofing_event_recipients')
			->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('publication_status', $qb->createNamedParameter('draft')))
			->orderBy('id', 'ASC')->setMaxResults($limit)->executeQuery());
		$claimed = [];
		foreach ($rows as $row) {
			$token = bin2hex(random_bytes(16));
			$qb = $this->db->getQueryBuilder();
			$updated = $qb->update('proofing_event_recipients')->set('publication_status', $qb->createNamedParameter('publishing'))
				->set('claim_token', $qb->createNamedParameter($token))->set('claim_until', $qb->createNamedParameter($now + 300, IQueryBuilder::PARAM_INT))
				->set('attempts', $qb->createFunction('attempts + 1'))->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($qb->expr()->eq('id', $qb->createNamedParameter((int)$row['id'], IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->eq('publication_status', $qb->createNamedParameter('draft')))->executeStatement();
			if ($updated === 1) $claimed[] = [...$row, 'claim_token' => $token];
		}
		return $claimed;
	}

	public function published(int $recipientId, int $linkId, string $invitationStatus, ?int $invitedAt, int $now, ?string $claimToken = null): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_event_recipients')->set('public_link_id', $qb->createNamedParameter($linkId, IQueryBuilder::PARAM_INT))
			->set('publication_status', $qb->createNamedParameter('published'))->set('delivery_status', $qb->createNamedParameter($invitedAt === null ? 'published' : 'invited'))
			->set('invitation_status', $qb->createNamedParameter($invitationStatus))->set('invited_at', $qb->createNamedParameter($invitedAt, IQueryBuilder::PARAM_INT))
			->set('error_code', $qb->createNamedParameter(null))->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->set('claim_token', $qb->createNamedParameter(null))->set('claim_until', $qb->createNamedParameter(null))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)));
		if ($claimToken !== null) $qb->andWhere($qb->expr()->eq('claim_token', $qb->createNamedParameter($claimToken)));
		if ($qb->executeStatement() !== 1) throw new \RuntimeException('Event publication claim was superseded');
	}

	public function failed(int $recipientId, string $code, int $now, ?string $claimToken = null): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_event_recipients')->set('publication_status', $qb->createNamedParameter('failed'))
			->set('delivery_status', $qb->createNamedParameter('failed'))->set('error_code', $qb->createNamedParameter($code))
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->set('claim_token', $qb->createNamedParameter(null))->set('claim_until', $qb->createNamedParameter(null))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)));
		if ($claimToken !== null) $qb->andWhere($qb->expr()->eq('claim_token', $qb->createNamedParameter($claimToken)));
		$qb->executeStatement();
	}

	/** @return array{processed: int, failed: int, pending: int} */
	public function progress(int $waveId): array {
		$qb = $this->db->getQueryBuilder();
		$rows = QueryResult::rows($qb->select('publication_status', $qb->func()->count('*', 'amount'))->from('proofing_event_recipients')
			->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))
			->groupBy('publication_status')->executeQuery());
		$counts = [];
		foreach ($rows as $row) $counts[(string)$row['publication_status']] = (int)$row['amount'];
		return ['processed' => ($counts['published'] ?? 0) + ($counts['failed'] ?? 0), 'failed' => $counts['failed'] ?? 0, 'pending' => ($counts['draft'] ?? 0) + ($counts['publishing'] ?? 0)];
	}

	public function updateWave(int $waveId, string $status, ?int $releaseAt, int $processed, int $failed, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_event_waves')->set('status', $qb->createNamedParameter($status))
			->set('release_at', $qb->createNamedParameter($releaseAt, IQueryBuilder::PARAM_INT))
			->set('processed_count', $qb->createNamedParameter($processed, IQueryBuilder::PARAM_INT))
			->set('failed_count', $qb->createNamedParameter($failed, IQueryBuilder::PARAM_INT))
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))->executeStatement();
	}

	public function retryFailed(int $waveId, int $now): int {
		$qb = $this->db->getQueryBuilder();
		return $qb->update('proofing_event_recipients')->set('publication_status', $qb->createNamedParameter('draft'))
			->set('attempts', $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT))->set('claim_token', $qb->createNamedParameter(null))->set('claim_until', $qb->createNamedParameter(null))
			->set('delivery_status', $qb->createNamedParameter('draft'))->set('error_code', $qb->createNamedParameter(null))
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('publication_status', $qb->createNamedParameter('failed')))->executeStatement();
	}

	/** @return list<array<string, mixed>> */
	public function recipients(int $waveId): array {
		$qb = $this->db->getQueryBuilder();
		return QueryResult::rows($qb->select('*')->from('proofing_event_recipients')
			->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))
			->orderBy('id', 'ASC')->executeQuery());
	}

	/**
	 * Recipients who already received their personal link by email and may ask for it again.
	 * @return list<array{id: int, email_cipher: string, invited_at: ?int}>
	 */
	public function invitedRecipients(int $galleryId): array {
		$qb = $this->db->getQueryBuilder();
		$rows = QueryResult::rows($qb->select('id', 'email_cipher', 'invited_at')->from('proofing_event_recipients')
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('delivery_status', $qb->createNamedParameter('invited')))
			->andWhere($qb->expr()->neq('publication_status', $qb->createNamedParameter('revoked')))
			->andWhere($qb->expr()->isNotNull('email_cipher'))
			->andWhere($qb->expr()->isNotNull('public_link_id'))
			->orderBy('id', 'ASC')->executeQuery());
		return array_map(static fn (array $row): array => ['id' => (int)$row['id'], 'email_cipher' => (string)$row['email_cipher'], 'invited_at' => $row['invited_at'] === null ? null : (int)$row['invited_at']], $rows);
	}

	public function isRecipientLink(int $galleryId, int $linkId): bool {
		$qb = $this->db->getQueryBuilder();
		return QueryResult::firstRow($qb->select('id')->from('proofing_event_recipients')
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('public_link_id', $qb->createNamedParameter($linkId, IQueryBuilder::PARAM_INT)))
			->setMaxResults(1)->executeQuery()) !== false;
	}

	/** @return array<string, mixed>|false */
	public function recipient(int $galleryId, int $recipientId): array|false {
		$qb = $this->db->getQueryBuilder();
		return QueryResult::firstRow($qb->select('*')->from('proofing_event_recipients')
			->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->eq('id', $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)))->executeQuery());
	}

	/** @param list<string> $setupKeys
	 * @return list<array<string, mixed>>
	 */
	public function latestRecipientsForSetupKeys(int $galleryId, array $setupKeys): array {
		if ($setupKeys === []) return [];
		$latest = $this->db->getQueryBuilder();
		$rows = QueryResult::rows($latest->select('setup_key')->selectAlias($latest->func()->max('id'), 'latest_id')->from('proofing_event_recipients')
			->where($latest->expr()->eq('gallery_id', $latest->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)))
			->andWhere($latest->expr()->in('setup_key', $latest->createNamedParameter($setupKeys, IQueryBuilder::PARAM_STR_ARRAY)))
			->groupBy('setup_key')->executeQuery());
		$ids = array_map(static fn (array $row): int => (int)$row['latest_id'], $rows);
		if ($ids === []) return [];
		$qb = $this->db->getQueryBuilder();
		return QueryResult::rows($qb->select('*')->from('proofing_event_recipients')
			->where($qb->expr()->in('id', $qb->createNamedParameter($ids, IQueryBuilder::PARAM_INT_ARRAY)))
			->orderBy('id', 'DESC')->executeQuery());
	}

	/** @return array{items: list<array<string, mixed>>, total: int, nextId: ?int} */
	public function recipientPage(int $galleryId, int $limit, ?int $beforeId, ?string $status, string $query, ?string $setupKey = null): array {
		$limit = max(1, min(100, $limit));
		$build = function () use ($galleryId, $beforeId, $status, $query, $setupKey): IQueryBuilder {
			$qb = $this->db->getQueryBuilder();
			$qb->from('proofing_event_recipients')->where($qb->expr()->eq('gallery_id', $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)));
			if ($beforeId !== null) $qb->andWhere($qb->expr()->lt('id', $qb->createNamedParameter($beforeId, IQueryBuilder::PARAM_INT)));
			if ($status !== null && $status !== '') $qb->andWhere($qb->expr()->eq('delivery_status', $qb->createNamedParameter($status)));
			if ($setupKey !== null) $qb->andWhere($qb->expr()->eq('setup_key', $qb->createNamedParameter($setupKey)));
			if ($query !== '') {
				$like = '%' . $this->db->escapeLikeParameter(mb_strtolower($query)) . '%';
				$qb->andWhere($qb->expr()->orX(
					$qb->expr()->iLike('display_name', $qb->createNamedParameter($like)),
					$qb->expr()->iLike('folder_path', $qb->createNamedParameter($like)),
				));
			}
			return $qb;
		};
		$rows = QueryResult::rows($build()->select('*')->orderBy('id', 'DESC')->setMaxResults($limit + 1)->executeQuery());
		$hasMore = count($rows) > $limit;
		if ($hasMore) array_pop($rows);
		$count = $this->db->getQueryBuilder();
		$count->select($count->func()->count())->from('proofing_event_recipients')->where($count->expr()->eq('gallery_id', $count->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT)));
		if ($status !== null && $status !== '') $count->andWhere($count->expr()->eq('delivery_status', $count->createNamedParameter($status)));
		if ($setupKey !== null) $count->andWhere($count->expr()->eq('setup_key', $count->createNamedParameter($setupKey)));
		if ($query !== '') {
			$like = '%' . $this->db->escapeLikeParameter(mb_strtolower($query)) . '%';
			$count->andWhere($count->expr()->orX($count->expr()->iLike('display_name', $count->createNamedParameter($like)), $count->expr()->iLike('folder_path', $count->createNamedParameter($like))));
		}
		$total = (int)QueryResult::value($count->executeQuery());
		$last = $rows === [] ? null : $rows[array_key_last($rows)];
		return ['items' => $rows, 'total' => $total, 'nextId' => $hasMore && $last !== null ? (int)$last['id'] : null];
	}

	/** @param list<array{folderId: int, path: string, name: string}> $groupRoots */
	public function updateRecipient(int $waveId, int $recipientId, int $folderId, string $folderPath, array $groupRoots, string $name, ?string $emailCipher, ?string $locale, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_event_recipients')->set('folder_id', $qb->createNamedParameter($folderId, IQueryBuilder::PARAM_INT))
			->set('folder_path', $qb->createNamedParameter($folderPath))->set('group_roots', $qb->createNamedParameter(json_encode(array_column($groupRoots, 'path'), JSON_THROW_ON_ERROR)))
			->set('display_name', $qb->createNamedParameter($name))->set('email_cipher', $qb->createNamedParameter($emailCipher))->set('locale', $qb->createNamedParameter($locale))
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))->where($qb->expr()->eq('id', $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)))->executeStatement();
		$delete = $this->db->getQueryBuilder();
		$delete->delete('proofing_event_roots')->where($delete->expr()->eq('recipient_id', $delete->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)))->executeStatement();
		$this->insertRoot($waveId, $recipientId, $folderId, $folderPath, 'private', null, $now);
		foreach ($groupRoots as $groupRoot) $this->insertRoot($waveId, $recipientId, $groupRoot['folderId'], $groupRoot['path'], 'group', $groupRoot['name'], $now);
	}

	public function replaceLink(int $recipientId, int $linkId, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_event_recipients')->set('public_link_id', $qb->createNamedParameter($linkId, IQueryBuilder::PARAM_INT))
			->set('publication_status', $qb->createNamedParameter('published'))->set('delivery_status', $qb->createNamedParameter('published'))
			->set('error_code', $qb->createNamedParameter(null))->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)))->executeStatement();
	}

	public function revokeRecipient(int $recipientId, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_event_recipients')->set('delivery_status', $qb->createNamedParameter('revoked'))
			->set('publication_status', $qb->createNamedParameter('revoked'))->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)))->executeStatement();
	}

	public function reconcileRecipient(int $recipientId, string $deliveryStatus, string $publicationStatus, ?string $errorCode, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_event_recipients')->set('delivery_status', $qb->createNamedParameter($deliveryStatus))
			->set('publication_status', $qb->createNamedParameter($publicationStatus))->set('error_code', $qb->createNamedParameter($errorCode))
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)))->executeStatement();
	}

	public function deleteRecipient(int $recipientId): void {
		$lookup = $this->db->getQueryBuilder();
		$waveId = QueryResult::value($lookup->select('wave_id')->from('proofing_event_recipients')->where($lookup->expr()->eq('id', $lookup->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)))->executeQuery());
		$roots = $this->db->getQueryBuilder();
		$roots->delete('proofing_event_roots')->where($roots->expr()->eq('recipient_id', $roots->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)))->executeStatement();
		$qb = $this->db->getQueryBuilder();
		$qb->delete('proofing_event_recipients')->where($qb->expr()->eq('id', $qb->createNamedParameter($recipientId, IQueryBuilder::PARAM_INT)))->executeStatement();
		if ($waveId !== false && $waveId !== null) {
			$progress = $this->progress((int)$waveId);
			$count = $this->db->getQueryBuilder();
			$total = (int)QueryResult::value($count->select($count->func()->count())->from('proofing_event_recipients')->where($count->expr()->eq('wave_id', $count->createNamedParameter((int)$waveId, IQueryBuilder::PARAM_INT)))->executeQuery());
			$wave = $this->db->getQueryBuilder();
			$wave->update('proofing_event_waves')->set('total_count', $wave->createNamedParameter($total, IQueryBuilder::PARAM_INT))
				->set('processed_count', $wave->createNamedParameter($progress['processed'], IQueryBuilder::PARAM_INT))->set('failed_count', $wave->createNamedParameter($progress['failed'], IQueryBuilder::PARAM_INT))
				->where($wave->expr()->eq('id', $wave->createNamedParameter((int)$waveId, IQueryBuilder::PARAM_INT)))->executeStatement();
		}
	}

	public function saveHandoff(int $waveId, string $cipher, int $expiresAt, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->insert('proofing_pin_handoffs')->values([
			'wave_id' => $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT), 'content_cipher' => $qb->createNamedParameter($cipher),
			'expires_at' => $qb->createNamedParameter($expiresAt, IQueryBuilder::PARAM_INT), 'consumed_at' => $qb->createNamedParameter(null, IQueryBuilder::PARAM_INT),
			'created_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
		])->executeStatement();
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_event_recipients')->set('pin_cipher', $qb->createNamedParameter(null))
			->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))->executeStatement();
	}

	public function handoffAvailable(int $waveId, int $now): bool {
		$qb = $this->db->getQueryBuilder();
		return QueryResult::value($qb->select('id')->from('proofing_pin_handoffs')->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))
			->andWhere($qb->expr()->isNull('consumed_at'))->andWhere($qb->expr()->gt('expires_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT)))
			->executeQuery()) !== false;
	}

	public function handoffExists(int $waveId): bool {
		$qb = $this->db->getQueryBuilder();
		return QueryResult::value($qb->select('id')->from('proofing_pin_handoffs')
			->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))
			->executeQuery()) !== false;
	}

	public function consumeHandoff(int $waveId, int $now): ?string {
		$this->db->beginTransaction();
		try {
			$qb = $this->db->getQueryBuilder();
			$row = QueryResult::firstRow($qb->select('id', 'content_cipher')->from('proofing_pin_handoffs')
				->where($qb->expr()->eq('wave_id', $qb->createNamedParameter($waveId, IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->isNull('consumed_at'))->andWhere($qb->expr()->gt('expires_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT)))->executeQuery());
			if ($row === false) { $this->db->commit(); return null; }
			$qb = $this->db->getQueryBuilder();
			$changed = $qb->update('proofing_pin_handoffs')->set('consumed_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
				->where($qb->expr()->eq('id', $qb->createNamedParameter((int)$row['id'], IQueryBuilder::PARAM_INT)))
				->andWhere($qb->expr()->isNull('consumed_at'))->executeStatement();
			$this->db->commit();
			return $changed === 1 ? (string)$row['content_cipher'] : null;
		} catch (\Throwable $exception) {
			$this->db->rollBack();
			throw $exception;
		}
	}
}
