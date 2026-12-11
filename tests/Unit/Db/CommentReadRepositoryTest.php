<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Db;

use OCA\ProofingGallery\Db\CommentReadRepository;
use OCA\ProofingGallery\Domain\CollaborationActor;
use OCP\DB\Exception;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\IUser;
use PHPUnit\Framework\TestCase;

final class CommentReadRepositoryTest extends TestCase {
	private function actor(): CollaborationActor {
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn('alice');
		$user->method('getDisplayName')->willReturn('Alice');
		return CollaborationActor::user($user);
	}

	private function failingRepository(int $reason): CommentReadRepository {
		$db = $this->createMock(IDBConnection::class);
		$query = $this->createMock(IQueryBuilder::class);
		$db->method('getQueryBuilder')->willReturn($query);
		$query->method('insert')->willReturnSelf();
		$query->method('values')->willReturnSelf();
		$query->method('createNamedParameter')->willReturn(':value');
		$error = new class($reason) extends Exception {
			public function __construct(private int $reason) { parent::__construct('database failure'); }
			public function getReason(): ?int { return $this->reason; }
		};
		$query->method('executeStatement')->willThrowException($error);
		return new CommentReadRepository($db);
	}

	public function testNextcloudWrappedDuplicateIsIdempotent(): void {
		$this->failingRepository(Exception::REASON_UNIQUE_CONSTRAINT_VIOLATION)->acknowledge(7, 10, $this->actor(), [11]);
		self::assertTrue(true);
	}

	public function testOtherDatabaseFailuresAreNotHidden(): void {
		$this->expectException(Exception::class);
		$this->failingRepository(Exception::REASON_DRIVER)->acknowledge(7, 10, $this->actor(), [11]);
	}
}
