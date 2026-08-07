<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Db;

use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;

final class IntegrationOutboxRepository {
	public function __construct(private IDBConnection $db) {
	}

	/** @param array<string, mixed> $payload */
	public function enqueue(?int $galleryId, string $eventType, array $payload, int $now): int {
		$qb = $this->db->getQueryBuilder();
		$qb->insert('proofing_int_outbox')->values([
			'gallery_id' => $galleryId === null ? $qb->createNamedParameter(null) : $qb->createNamedParameter($galleryId, IQueryBuilder::PARAM_INT),
			'event_type' => $qb->createNamedParameter($eventType),
			'payload_json' => $qb->createNamedParameter(json_encode($payload, JSON_THROW_ON_ERROR)),
			'attempts' => $qb->createNamedParameter(0, IQueryBuilder::PARAM_INT),
			'available_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
			'created_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
			'updated_at' => $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT),
		])->executeStatement();
		return (int)$this->db->lastInsertId('proofing_int_outbox');
	}

	/** @return list<array<string, mixed>> */
	public function ready(int $now, int $limit = 100): array {
		$qb = $this->db->getQueryBuilder();
		return QueryResult::rows($qb->select('*')->from('proofing_int_outbox')
			->where($qb->expr()->lte('available_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT)))
			->orderBy('id', 'ASC')->setMaxResults(max(1, min(500, $limit)))->executeQuery());
	}

	public function delete(int $id): void {
		$qb = $this->db->getQueryBuilder();
		$qb->delete('proofing_int_outbox')
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	public function retry(int $id, int $attempts, int $now): void {
		$qb = $this->db->getQueryBuilder();
		$qb->update('proofing_int_outbox')
			->set('attempts', $qb->createNamedParameter($attempts, IQueryBuilder::PARAM_INT))
			->set('available_at', $qb->createNamedParameter($now + min(3600, 30 * (2 ** min(7, $attempts))), IQueryBuilder::PARAM_INT))
			->set('updated_at', $qb->createNamedParameter($now, IQueryBuilder::PARAM_INT))
			->where($qb->expr()->eq('id', $qb->createNamedParameter($id, IQueryBuilder::PARAM_INT)))
			->executeStatement();
	}

	/** @return array{pending: int, retrying: int, oldestCreatedAt: ?int, maxAttempts: int} */
	public function health(): array {
		$qb = $this->db->getQueryBuilder();
		$row = QueryResult::row($qb->select(
			$qb->func()->count('*', 'pending'),
			$qb->selectAlias($qb->func()->sum('attempts'), 'attempts_sum'),
			$qb->selectAlias($qb->func()->min('created_at'), 'oldest_created_at'),
			$qb->selectAlias($qb->func()->max('attempts'), 'max_attempts'),
		)->from('proofing_int_outbox')->executeQuery());
		$pending = (int)($row['pending'] ?? 0);
		if ($pending === 0) {
			return ['pending' => 0, 'retrying' => 0, 'oldestCreatedAt' => null, 'maxAttempts' => 0];
		}

		$retrying = $this->db->getQueryBuilder();
		$retrying->select($retrying->func()->count())
			->from('proofing_int_outbox')
			->where($retrying->expr()->gt('attempts', $retrying->createNamedParameter(0, IQueryBuilder::PARAM_INT)));

		return [
			'pending' => $pending,
			'retrying' => (int)$retrying->executeQuery()->fetchOne(),
			'oldestCreatedAt' => isset($row['oldest_created_at']) ? (int)$row['oldest_created_at'] : null,
			'maxAttempts' => (int)($row['max_attempts'] ?? 0),
		];
	}
}
