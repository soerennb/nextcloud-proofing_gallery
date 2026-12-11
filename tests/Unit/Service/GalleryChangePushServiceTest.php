<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\GalleryChangePushService;
use OCP\App\IAppManager;
use OCP\IUser;
use OCP\IUserManager;
use PHPUnit\Framework\TestCase;
use Psr\Container\ContainerInterface;
use Psr\Log\LoggerInterface;

final class GalleryChangePushServiceTest extends TestCase {
	public function testUsesAnExplicitRecipientAndOnlyTheNamespacedInvalidationPayload(): void {
		$user = $this->createMock(IUser::class);
		$users = $this->createMock(IUserManager::class);
		$users->expects(self::once())->method('get')->with('owner')->willReturn($user);
		$apps = $this->createMock(IAppManager::class);
		$apps->expects(self::once())->method('isEnabledForUser')->with('notify_push', $user)->willReturn(true);
		$queue = new class {
			public array $messages = [];
			public function push(string $channel, mixed $message): void { $this->messages[] = [$channel, $message]; }
		};
		$container = $this->createMock(ContainerInterface::class);
		// Nextcloud can lazily resolve an enabled app's queue even when has() returns false.
		$container->method('has')->willReturn(false);
		$container->method('get')->with('OCA\\NotifyPush\\Queue\\IQueue')->willReturn($queue);
		$service = new GalleryChangePushService($apps, $users, $container, $this->createMock(LoggerInterface::class));
		$service->publish(7, 'owner', 'comments');
		self::assertSame([['notify_custom', ['user' => 'owner', 'message' => 'proofing_gallery:changed', 'body' => ['galleryId' => 7, 'kind' => 'comments']]]], $queue->messages);
	}

	public function testMissingPushDoesNotBootstrapAnOptionalAppOrBreakTheGalleryAction(): void {
		$users = $this->createMock(IUserManager::class);
		$users->method('get')->willReturn($this->createMock(IUser::class));
		$apps = $this->createMock(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturn(false);
		$container = $this->createMock(ContainerInterface::class);
		$container->expects(self::never())->method('get');
		$service = new GalleryChangePushService($apps, $users, $container, $this->createMock(LoggerInterface::class));
		$service->publish(7, 'owner', 'read');
		$service->publish(7, 'owner', 'notify_file');
		$service->publish(7, '', 'comments');
	}

	public function testPushFailureIsBestEffortAndLogged(): void {
		$users = $this->createMock(IUserManager::class);
		$users->method('get')->willReturn($this->createMock(IUser::class));
		$apps = $this->createMock(IAppManager::class);
		$apps->method('isEnabledForUser')->willReturn(true);
		$container = $this->createMock(ContainerInterface::class);
		$container->method('has')->willReturn(true);
		$container->method('get')->willThrowException(new \RuntimeException('Temporarily unavailable'));
		$logger = $this->createMock(LoggerInterface::class);
		$logger->expects(self::once())->method('debug');
		(new GalleryChangePushService($apps, $users, $container, $logger))->publish(7, 'owner', 'comments');
	}
}
