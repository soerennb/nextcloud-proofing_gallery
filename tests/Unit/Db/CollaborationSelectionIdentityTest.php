<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Db;

use OCA\ProofingGallery\Db\CollaborationRepository;
use OCP\DB\IResult;
use OCP\DB\QueryBuilder\IExpressionBuilder;
use OCP\DB\QueryBuilder\IFunctionBuilder;
use OCP\DB\QueryBuilder\IQueryBuilder;
use OCP\IDBConnection;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;

final class CollaborationSelectionIdentityTest extends TestCase {
	public function testAccountSelectionRemainsScopedToAccountAndLink(): void {
		$this->assertSelectionScope(null, 'reviewer', 's.actor_uid', 'reviewer');
	}

	public function testGuestSelectionRemainsScopedToGuestAndLink(): void {
		$this->assertSelectionScope(42, null, 's.guest_id', 42);
	}

	public function testMissingIdentityCannotReadAnotherReviewersSelection(): void {
		$db = $this->createMock(IDBConnection::class);
		$db->expects(self::never())->method('getQueryBuilder');
		$this->expectException(\InvalidArgumentException::class);
		(new CollaborationRepository($db, $this->createMock(IUserManager::class)))->latestSelectionForLink(7, 9, null);
	}

	public function testRejectedSelectionDeleteLeavesItsPhotosUntouched(): void {
		$db = $this->createMock(IDBConnection::class);
		$delete = $this->createMock(IQueryBuilder::class);
		$binding = $this->createMock(IQueryBuilder::class);
		$db->expects(self::exactly(2))->method('getQueryBuilder')->willReturn($delete, $binding);
		$delete->expects(self::once())->method('delete')->with('proofing_selections')->willReturnSelf();
		$delete->method('andWhere')->willReturnSelf();
		$delete->expects(self::once())->method('executeStatement')->willReturn(0);
		$binding->expects(self::once())->method('select')->with('id')->willReturnSelf();
		$binding->expects(self::once())->method('from')->with('proofing_review_rounds')->willReturnSelf();
		foreach ([$delete, $binding] as $query) {
			$query->method('expr')->willReturn($this->createStub(IExpressionBuilder::class));
			$query->method('where')->willReturnSelf();
		}
		$repository = new CollaborationRepository($db, $this->createStub(IUserManager::class));
		self::assertFalse($repository->deleteSelection(42, 'completed'));
	}

	public function testCountsAllStatusesWithinTheRequestedLink(): void {
		$db = $this->createStub(IDBConnection::class);
		$query = $this->createMock(IQueryBuilder::class);
		$db->method('getQueryBuilder')->willReturn($query);
		foreach (['select', 'selectAlias', 'from', 'where', 'andWhere'] as $method) $query->method($method)->willReturnSelf();
		$query->expects(self::once())->method('groupBy')->with('status')->willReturnSelf();
		$query->method('createNamedParameter')->willReturnCallback(static fn (int $value): string => (string)$value);
		$query->method('func')->willReturn($this->createStub(IFunctionBuilder::class));
		$expressions = $this->createStub(IExpressionBuilder::class);
		$fields = [];
		$expressions->method('eq')->willReturnCallback(static function (string $field, string $value) use (&$fields): string {
			$fields[$field] = $value;
			return $field . ' = ' . $value;
		});
		$query->method('expr')->willReturn($expressions);
		$result = $this->createStub(IResult::class);
		$result->method('fetchAll')->willReturn([
			['status' => 'submitted', 'item_count' => '1'],
			['status' => 'open', 'item_count' => '50'],
			['status' => 'completed', 'item_count' => '50'],
		]);
		$query->method('executeQuery')->willReturn($result);
		$repository = new CollaborationRepository($db, $this->createStub(IUserManager::class));
		self::assertSame(['open' => 51, 'completed' => 50, 'all' => 101], $repository->selectionCounts(7, 9));
		self::assertSame(['gallery_id' => '7', 'public_link_id' => '9'], $fields);
	}

	private function assertSelectionScope(?int $guestId, ?string $uid, string $column, int|string $value): void {
		$db = $this->createMock(IDBConnection::class);
		$query = $this->createMock(IQueryBuilder::class);
		$db->method('getQueryBuilder')->willReturn($query);
		foreach (['select', 'from', 'leftJoin', 'where', 'andWhere', 'groupBy', 'orderBy', 'addOrderBy', 'setMaxResults'] as $method) {
			$query->method($method)->willReturnSelf();
		}
		$query->method('createNamedParameter')->willReturnCallback(static fn (mixed $value): string => json_encode($value, JSON_THROW_ON_ERROR));
		$expressions = $this->createMock(IExpressionBuilder::class);
		$query->method('func')->willReturn($this->createMock(IFunctionBuilder::class));
		$comparisons = [];
		$expressions->method('eq')->willReturnCallback(static function (string $left, mixed $right) use (&$comparisons): string {
			$comparisons[$left] = $right;
			return $left . ' = ' . $right;
		});
		$query->method('expr')->willReturn($expressions);
		$result = $this->createMock(IResult::class);
		$result->method('fetch')->willReturn(['id' => 11, 'item_count' => 2]);
		$query->method('executeQuery')->willReturn($result);
		$repository = new CollaborationRepository($db, $this->createMock(IUserManager::class));
		self::assertSame(11, $repository->latestSelectionForLink(7, 9, $guestId, $uid)['id']);
		self::assertSame('7', $comparisons['s.gallery_id']);
		self::assertSame('9', $comparisons['s.public_link_id']);
		self::assertSame(json_encode($value, JSON_THROW_ON_ERROR), $comparisons[$column]);
		self::assertArrayNotHasKey($guestId === null ? 's.guest_id' : 's.actor_uid', $comparisons);
	}
}
