<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\PolicyService;
use OCA\ProofingGallery\Service\VideoCommandRunner;
use OCA\ProofingGallery\Service\VideoTranscodeService;
use OCP\IConfig;
use PHPUnit\Framework\TestCase;

final class WebVersionMetadataTest extends TestCase {
	/** The web version reaches people without download rights, so location and comments of the recording must stay out. */
	public function testConversionDropsTheMetadataOfTheRecording(): void {
		$directory = sys_get_temp_dir() . '/proofing-ffmpeg-' . bin2hex(random_bytes(6));
		mkdir($directory);
		$ffmpeg = $directory . '/ffmpeg';
		file_put_contents($ffmpeg, "#!/bin/sh\nfor last; do :; done\nprintf '%s ' \"\$@\" > \"\$last\"\n");
		chmod($ffmpeg, 0700);
		$config = $this->createMock(IConfig::class);
		$config->method('getAppValue')->willReturnCallback(static fn (string $app, string $key, string $default): string => $key === 'instanceSettingsV2'
			? json_encode(['media' => ['ffmpegPath' => $ffmpeg]], JSON_THROW_ON_ERROR) : $default);
		$class = new \ReflectionClass(VideoTranscodeService::class);
		$service = $class->newInstanceWithoutConstructor();
		$class->getProperty('policies')->setValue($service, new PolicyService($config));
		$class->getProperty('commands')->setValue($service, new VideoCommandRunner());
		try {
			$class->getMethod('transcode')->invoke($service, 'in.mp4', $directory . '/out.mp4', $directory . '/out.jpg');
			$arguments = (string)file_get_contents($directory . '/out.mp4');
			self::assertStringContainsString('-map_metadata -1 -map_metadata:s:v -1 -map_metadata:s:a -1 -map_chapters -1', $arguments);
			self::assertStringContainsString('-map_metadata -1', (string)file_get_contents($directory . '/out.jpg'));
			self::assertNotSame('web-h264', VideoTranscodeService::PROFILE, 'Web versions made before the metadata was dropped must not be served');
		} finally {
			array_map('unlink', glob($directory . '/*') ?: []);
			rmdir($directory);
		}
	}
}
