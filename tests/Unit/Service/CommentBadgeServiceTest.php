<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Db\CommentReadRepository;
use OCA\ProofingGallery\Db\Gallery;
use OCA\ProofingGallery\Db\Guest;
use OCA\ProofingGallery\Db\PublicLink;
use OCA\ProofingGallery\Domain\CollaborationActor;
use OCA\ProofingGallery\Domain\PublicLinkPolicy;
use OCA\ProofingGallery\Dto\GallerySettings;
use OCA\ProofingGallery\Dto\PublicShareContext;
use OCA\ProofingGallery\Service\CapabilityPolicyService;
use OCA\ProofingGallery\Service\CollectionService;
use OCA\ProofingGallery\Service\CommentBadgeService;
use OCA\ProofingGallery\Service\GalleryChangePushService;
use OCA\ProofingGallery\Service\CoreSharingPolicyService;
use OCA\ProofingGallery\Service\FeedbackPolicyService;
use OCA\ProofingGallery\Service\FolderService;
use OCA\ProofingGallery\Service\MediaTypePolicy;
use OCA\ProofingGallery\Service\PolicyService;
use OCA\ProofingGallery\Service\PublicMediaResolver;
use OCP\Files\File;
use OCP\Files\Folder;
use OCP\IConfig;
use OCP\IGroupManager;
use OCP\IUser;
use OCP\Share\IShare;
use PHPUnit\Framework\TestCase;

final class CommentBadgeServiceTest extends TestCase {
	private function actor(string $uid = 'alice'): CollaborationActor {
		$user = $this->createMock(IUser::class);
		$user->method('getUID')->willReturn($uid);
		$user->method('getDisplayName')->willReturn($uid);
		return CollaborationActor::user($user);
	}

	private function row(int $id, int $fileId, ?string $author = 'bob', ?int $read = null): array {
		return ['id' => $id, 'file_id' => $fileId, 'actor_uid' => $author, 'guest_id' => null, 'read_id' => $read];
	}

	/** @return array{CommentBadgeService, PublicShareContext} */
	private function fixture(CommentReadRepository $reads, array $paths, string $visibility = 'collaborative', bool $enabled = true, ?callable $resolved = null, ?GalleryChangePushService $changes = null): array {
		$nodes = [];
		foreach ($paths as $id => $path) {
			$node = $this->createMock(str_ends_with($path, '/') ? Folder::class : File::class);
			$node->method('getId')->willReturn($id);
			$node->method('getPath')->willReturn('/root/' . rtrim($path, '/'));
			$node->method('isReadable')->willReturn(true);
			if ($node instanceof File) $node->method('getMimeType')->willReturn(str_ends_with($path, '.mp4') ? 'video/mp4' : 'image/jpeg');
			$nodes[$id] = $node;
		}
		$root = $this->createMock(Folder::class);
		$root->method('getPath')->willReturn('/root');
		$root->method('isSubNode')->willReturn(true);
		$root->method('getById')->willReturnCallback(static function (int $id) use ($nodes, $resolved): array {
			if ($resolved !== null) $resolved($id);
			return isset($nodes[$id]) ? [$nodes[$id]] : [];
		});
		$gallery = new Gallery(); $gallery->setId(7);
		$settings = GallerySettings::fromArray(['mode' => 'collaboration', 'review' => ['comments' => $enabled, 'visibility' => $visibility]]);
		$context = new PublicShareContext($this->createMock(IShare::class), $gallery, $settings, new PublicLink(), PublicLinkPolicy::fromArray(['comments' => $enabled]), $root);
		$config = $this->createMock(IConfig::class);
		$config->method('getAppValue')->willReturnCallback(static fn (string $app, string $key, string $default): string => $default);
		$feedback = new FeedbackPolicyService(new CapabilityPolicyService(new PolicyService($config), new CoreSharingPolicyService($config), $this->createMock(IGroupManager::class)));
		$collections = (new \ReflectionClass(CollectionService::class))->newInstanceWithoutConstructor();
		$folders = (new \ReflectionClass(FolderService::class))->newInstanceWithoutConstructor();
		return [new CommentBadgeService($reads, $folders, $collections, new PublicMediaResolver($collections, new MediaTypePolicy(), new \OCA\ProofingGallery\Service\PublicMediaVisibility($this->createMock(\OCA\ProofingGallery\Db\OwnerCullReader::class))), $feedback, $changes ?? $this->createMock(GalleryChangePushService::class)), $context];
	}

	public function testFoldersCountDistinctDescendantImagesAndUnreadIsIndividual(): void {
		$reads = $this->createMock(CommentReadRepository::class);
		$reads->method('comments')->willReturnCallback(fn ($gallery, $actor): array => [
			$this->row(1, 10, 'bob', $actor?->userUid() === 'alice' ? 11 : null),
			$this->row(2, 10, 'alice'), $this->row(3, 11, 'alice'), $this->row(4, 12, 'bob'),
		]);
		[$service, $context] = $this->fixture($reads, [100 => 'album/', 101 => 'album/sub/', 10 => 'album/a.jpg', 11 => 'album/sub/b.jpg', 12 => 'other/c.jpg']);
		$alice = $service->summaries($context->gallery, $this->actor(), [100, 101, 10, 999], $context);
		self::assertSame(['count' => 2, 'hasUnread' => false], $alice[100]);
		self::assertSame(['count' => 1, 'hasUnread' => false], $alice[101]);
		self::assertSame(['count' => 2, 'hasUnread' => false], $alice[10]);
		self::assertSame(['count' => 0, 'hasUnread' => false], $alice[999]);
		self::assertTrue($service->summaries($context->gallery, $this->actor('carol'), [100], $context)[100]['hasUnread']);
		self::assertFalse($service->summaries($context->gallery, null, [100], $context)[100]['hasUnread']);
	}

	public function testResolvedThreadsDoNotCountForImagesOrFoldersUntilRestored(): void {
		$resolved = true;
		$reads = $this->createMock(CommentReadRepository::class);
		$reads->method('comments')->willReturnCallback(function () use (&$resolved): array {
			return [
				$this->row(1, 10) + ['resolved_at' => $resolved ? 123 : null],
				$this->row(2, 10) + ['resolved_at' => $resolved ? 123 : null],
				$this->row(3, 11) + ['resolved_at' => $resolved ? 123 : null],
				$this->row(4, 11, 'alice'),
			];
		});
		[$service, $context] = $this->fixture($reads, [100 => 'album/', 101 => 'album/sub/', 10 => 'album/sub/a.jpg', 11 => 'album/b.jpg']);
		$counts = $service->summaries($context->gallery, $this->actor(), [100, 101, 10, 11], $context);
		self::assertSame(['count' => 0, 'hasUnread' => false], $counts[10]);
		self::assertSame(['count' => 0, 'hasUnread' => false], $counts[101]);
		self::assertSame(['count' => 1, 'hasUnread' => false], $counts[11]);
		self::assertSame(['count' => 1, 'hasUnread' => false], $counts[100]);
		$resolved = false;
		$counts = $service->summaries($context->gallery, $this->actor(), [100, 101, 10, 11], $context);
		self::assertSame(['count' => 2, 'hasUnread' => true], $counts[10]);
		self::assertSame(['count' => 1, 'hasUnread' => true], $counts[101]);
		self::assertSame(['count' => 2, 'hasUnread' => true], $counts[100]);
	}

	public function testAcknowledgementOnlyIncludesAccessibleSnapshotComments(): void {
		$actor = $this->actor();
		$reads = $this->createMock(CommentReadRepository::class);
		$reads->expects(self::once())->method('comments')->with(7, $actor, true, 10)->willReturn([$this->row(2, 10), $this->row(3, 10)]);
		$reads->expects(self::once())->method('acknowledge')->with(7, 10, $actor, [2]);
		$changes = $this->createMock(GalleryChangePushService::class);
		$changes->expects(self::once())->method('publish')->with(7, 'alice', 'read');
		[$service, $context] = $this->fixture($reads, [10 => 'a.jpg'], 'private', changes: $changes);
		$context->gallery->setOwnerUid('another-owner');
		$service->acknowledge($context->gallery, $actor, 10, [1, 2, 99], $context);
	}

	public function testGuestReadDoesNotNotifyAnAccountOrGalleryOwner(): void {
		$guest = new Guest(); $guest->setId(9); $guest->setPublicId('guest'); $guest->setDisplayName('Guest'); $guest->setCreatedAt(1);
		$viewer = CollaborationActor::guest($guest);
		$reads = $this->createMock(CommentReadRepository::class);
		$reads->method('comments')->willReturn([$this->row(2, 10)]);
		$reads->expects(self::once())->method('acknowledge')->with(7, 10, $viewer, [2]);
		$changes = $this->createMock(GalleryChangePushService::class);
		$changes->expects(self::never())->method('publish');
		[$service, $context] = $this->fixture($reads, [10 => 'a.jpg'], changes: $changes);
		$context->gallery->setOwnerUid('owner');
		$service->acknowledge($context->gallery, $viewer, 10, [2], $context);
	}

	public function testDisabledCommentsDoNotQueryOrExposeCounts(): void {
		$reads = $this->createMock(CommentReadRepository::class);
		$reads->expects(self::never())->method('comments');
		[$service, $context] = $this->fixture($reads, [], enabled: false);
		self::assertSame([10 => ['count' => 0, 'hasUnread' => false]], $service->summaries($context->gallery, $this->actor(), [10], $context));
	}

	public function testImageSummariesDoNotResolveUnrequestedImages(): void {
		$reads = $this->createMock(CommentReadRepository::class);
		$reads->method('comments')->willReturn([$this->row(1, 10), $this->row(2, 11)]);
		$resolved = [];
		[$service, $context] = $this->fixture($reads, [10 => 'a.jpg', 11 => 'b.jpg'], resolved: static function (int $id) use (&$resolved): void { $resolved[] = $id; });
		self::assertSame([10 => ['count' => 1, 'hasUnread' => true]], $service->summaries($context->gallery, $this->actor(), [10], $context));
		self::assertSame([10, 10], $resolved);
	}

	public function testUnavailableTargetsDoNotQueryComments(): void {
		$reads = $this->createMock(CommentReadRepository::class);
		$reads->expects(self::never())->method('comments');
		[$service, $context] = $this->fixture($reads, []);
		self::assertSame([999 => ['count' => 0, 'hasUnread' => false]], $service->summaries($context->gallery, $this->actor(), [999], $context));
	}

	public function testTwoHundredFoldersDoNotDependOnLoadedImagePages(): void {
		$reads = $this->createMock(CommentReadRepository::class);
		$paths = []; $rows = [];
		for ($folder = 1; $folder <= 200; $folder++) {
			$paths[$folder] = "album$folder/";
			for ($photo = 1; $photo <= 26; $photo++) {
				$id = 1000 + $folder * 26 + $photo;
				$paths[$id] = "album$folder/sub/photo$photo.jpg";
				$rows[] = $this->row($id, $id);
			}
		}
		$reads->expects(self::once())->method('comments')->willReturn($rows);
		[$service, $context] = $this->fixture($reads, $paths);
		$result = $service->summaries($context->gallery, $this->actor(), range(1, 200), $context);
		self::assertCount(200, $result);
		foreach ($result as $summary) self::assertSame(['count' => 26, 'hasUnread' => true], $summary);
	}

	public function testMalformedIdsAreRejected(): void {
		foreach (['', '0', '-1', '1,x', '1,', '9223372036854775808', implode(',', range(1, 201))] as $invalid) {
			try { CommentBadgeService::parseIds($invalid); self::fail('Accepted invalid IDs'); }
			catch (\InvalidArgumentException) { self::assertTrue(true); }
		}
		self::assertSame([1, 2], CommentBadgeService::parseIds('1,2,1'));
	}
}
