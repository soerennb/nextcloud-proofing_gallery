<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Db\{CollaborationRepository, Gallery, GalleryMapper, Guest, ManagerMapper, PinThreadRepository, PublicLink};
use OCA\ProofingGallery\Domain\{CollaborationActor, CollaborationReadScope, PublicLinkPolicy};
use OCA\ProofingGallery\Dto\{GallerySettings, PublicShareContext};
use OCA\ProofingGallery\Exception\PolicyViolationException;
use OCA\ProofingGallery\Service\{CapabilityPolicyService, CoreSharingPolicyService, FeedbackPolicyService, GalleryAccessService, NotificationService, PinThreadService, PolicyService};
use OCP\AppFramework\Utility\ITimeFactory;
use OCP\DB\IResult;
use OCP\DB\QueryBuilder\{IExpressionBuilder, IQueryBuilder};
use OCP\Files\Folder;
use OCP\{IConfig, IDBConnection, IGroupManager, IUser, IUserManager};
use OCP\Share\IShare;
use PHPUnit\Framework\MockObject\MockObject;
use PHPUnit\Framework\TestCase;

final class PinThreadServiceTest extends TestCase {
	private PinThreadService $service;
	private PinThreadRepository&MockObject $threads;
	private IDBConnection&MockObject $db;
	private Gallery $gallery;
	private ?int $resolvedAt = null;

	protected function setUp(): void {
		$this->gallery = new Gallery();
		$this->gallery->setId(1);
		$this->gallery->setOwnerUid('owner');
		$this->context();
		$this->threads = $this->createMock(PinThreadRepository::class);
		$this->threads->method('roots')->willReturnCallback(fn () => [
			7 => ['file_id' => 3, 'guest_id' => 5, 'actor_uid' => null, 'resolved_at' => $this->resolvedAt],
		]);
		$this->db = $this->createMock(IDBConnection::class);
		// Run mutations inside a caller-owned transaction, without publishing notifications.
		$this->db->method('inTransaction')->willReturn(true);
		$users = $this->createStub(IUserManager::class);
		$groups = $this->createStub(IGroupManager::class);
		$config = $this->createStub(IConfig::class);
		$config->method('getAppValue')->willReturnCallback(static fn ($app, $key, $default) => $default);
		$clock = $this->createStub(ITimeFactory::class);
		$clock->method('getTime')->willReturn(123);
		$this->service = new PinThreadService(
			$this->threads, new CollaborationRepository($this->db, $users),
			new GalleryAccessService(new GalleryMapper($this->db), new ManagerMapper($this->db), $users, $groups),
			new FeedbackPolicyService(new CapabilityPolicyService(new PolicyService($config), new CoreSharingPolicyService($config), $groups)),
			$this->db, $clock, (new \ReflectionClass(NotificationService::class))->newInstanceWithoutConstructor(),
		);
	}

	private function context(string $visibility = 'collaborative', bool $enabled = true): PublicShareContext {
		$settings = GallerySettings::fromArray(['mode' => 'collaboration', 'review' => ['comments' => true, 'annotations' => true, 'visibility' => $visibility]]);
		$this->gallery->setSettings(json_encode($settings, JSON_THROW_ON_ERROR));
		return new PublicShareContext($this->createStub(IShare::class), $this->gallery, $settings, new PublicLink(),
			PublicLinkPolicy::fromArray(['comments' => true, 'annotations' => $enabled]), $this->createStub(Folder::class));
	}

	private function guest(int $id = 5): CollaborationActor {
		$guest = new Guest();
		$guest->setId($id);
		return CollaborationActor::guest($guest);
	}

	private function query(IResult $result): IQueryBuilder {
		$query = $this->createStub(IQueryBuilder::class);
		foreach (['select', 'from', 'where', 'andWhere', 'orderBy'] as $method) $query->method($method)->willReturnSelf();
		$query->method('expr')->willReturn($this->createStub(IExpressionBuilder::class));
		$query->method('executeQuery')->willReturn($result);
		return $query;
	}

	private function event(): IQueryBuilder {
		$query = $this->createMock(IQueryBuilder::class);
		$query->expects(self::once())->method('insert')->with('proofing_events')->willReturnSelf();
		$query->method('values')->willReturnSelf();
		$query->expects(self::once())->method('executeStatement')->willReturn(1);
		return $query;
	}

	public function testAuthorResolvesPrivateThreadOnlyOnce(): void {
		$context = $this->context('private');
		$this->threads->expects(self::once())->method('setResolvedAt')->with(1, 7, 123)
			->willReturnCallback(function (): void { $this->resolvedAt = 123; });
		$this->db->expects(self::once())->method('getQueryBuilder')->willReturn($this->event());
		$this->db->expects(self::never())->method('commit');
		foreach ([1, 2] as $attempt) {
			self::assertSame(['threadId' => 7, 'resolvedAt' => 123], $this->service->setResolution($this->gallery, $this->guest(), 3, 7, true, $context));
		}
	}

	public function testEditorCanRestoreAnotherAuthorsSharedThread(): void {
		$this->resolvedAt = 99;
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('editor');
		$user->method('getDisplayName')->willReturn('Photographer');
		$membership = $this->createStub(IResult::class);
		$membership->method('fetch')->willReturn(['gallery_id' => 1, 'role' => 'editor'], false);
		$this->db->expects(self::exactly(2))->method('getQueryBuilder')->willReturn($this->query($membership), $this->event());
		$this->threads->expects(self::once())->method('setResolvedAt')->with(1, 7, null);
		self::assertNull($this->service->setResolution($this->gallery, CollaborationActor::user($user), 3, 7, false, $this->context())['resolvedAt']);
	}

	public function testOtherGuestCannotResolveVisibleThread(): void {
		$this->threads->expects(self::never())->method('setResolvedAt');
		$this->expectException(PolicyViolationException::class);
		$this->expectExceptionMessage('You cannot resolve');
		$this->service->setResolution($this->gallery, $this->guest(8), 3, 7, true, $this->context());
	}

	public function testPrivateThreadIsHiddenFromOtherGuests(): void {
		$this->expectException(\InvalidArgumentException::class);
		$this->service->setResolution($this->gallery, $this->guest(8), 3, 7, true, $this->context('private'));
	}

	public function testDisabledAnnotationsDenyBeforeLocking(): void {
		$this->threads->expects(self::never())->method('lock');
		$this->expectException(PolicyViolationException::class);
		$this->service->setResolution($this->gallery, $this->guest(), 3, 7, true, $this->context(enabled: false));
	}

	public function testResolvedRootBlocksEditingReplies(): void {
		$this->resolvedAt = 99;
		$this->threads->expects(self::once())->method('rootId')->with(1, 8)->willReturn(7);
		$this->threads->expects(self::once())->method('lock')->with(1, 7);
		$this->expectException(PolicyViolationException::class);
		$this->service->assertWritable(1, 8);
	}

	public function testResolvedRootBlocksNewRepliesAfterVisibilityCheck(): void {
		$this->resolvedAt = 99;
		$this->threads->expects(self::once())->method('lock')->with(1, 7);
		$root = $this->createStub(IResult::class);
		$root->method('fetch')->willReturn(['id' => 7]);
		$annotations = $this->createStub(IResult::class);
		$annotations->method('fetchAll')->willReturn([['comment_id' => 7, 'x' => 1, 'y' => 2, 'width' => 3, 'height' => 4]]);
		$this->db->expects(self::exactly(2))->method('getQueryBuilder')->willReturn($this->query($root), $this->query($annotations));
		$this->expectException(PolicyViolationException::class);
		$this->service->replyAnnotation(1, 3, 7, CollaborationReadScope::guest(5));
	}

	public function testDecorateUsesRootOwnershipAndManagementVisibility(): void {
		$this->context('private');
		$this->resolvedAt = 99;
		$user = $this->createStub(IUser::class);
		$user->method('getUID')->willReturn('owner');
		$user->method('getDisplayName')->willReturn('Photographer');
		$owner = CollaborationActor::user($user);
		$comments = [['id' => 7, 'annotated' => true], ['id' => 8, 'threadId' => 7], ['id' => 9]];
		$flags = fn (?CollaborationActor $actor, bool $management = false) => array_column($this->service->decorate($this->gallery, $comments, $actor, $management), 'canResolve');
		self::assertSame([true, true, false], $flags($this->guest()));
		self::assertSame([false, false, false], $flags(null));
		self::assertSame([false, false, false], $flags($this->guest(8)));
		self::assertSame([false, false, false], $flags($owner));
		self::assertSame([true, true, false], $flags($owner, true));
	}
}
