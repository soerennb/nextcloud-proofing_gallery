<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\CsvEncoder;
use OCA\ProofingGallery\Service\SelectionExport;
use OCP\Files\File;
use PHPUnit\Framework\TestCase;

final class SelectionExportTest extends TestCase {
	public function testThousandFilesResolvedOnceAndMissingFilesOmittedBeforeEnrichment(): void {
		$file = $this->createStub(File::class);
		$file->method('getName')->willReturn('=test".png');
		$calls = [];
		$resolve = static function (int $id) use (&$calls, $file): ?File {
			$calls[] = $id;
			return $id === 2 ? null : $file;
		};
		$ids = range(1000, 1);
		$export = (new SelectionExport(new CsvEncoder()))->render('My picks', 'preview', $ids, ['filename'], $resolve,
			static function (array $files) use ($ids): array {
				self::assertSame(array_values(array_diff($ids, [2])), array_keys($files));
				return array_map(static fn (File $item): array => [$item->getName()], array_values($files));
			});
		self::assertSame($ids, $calls);
		self::assertSame('My-picks-preview.csv', $export['filename']);
		self::assertSame("\xEF\xBB\xBF\"filename\"\r\n" . str_repeat("\"'=test\"\".png\"\r\n", 999), $export['content']);
	}

	public function testTextFormatsKeepOrderAndSkipEnrichment(): void {
		$resolve = function (int $id): ?File {
			if ($id === 2) return null;
			$file = $this->createStub(File::class);
			$file->method('getName')->willReturn($id . '"A.png');
			return $file;
		};
		foreach (['plain' => "3\"A.png\n1\"A.png\n", 'search' => 'name:"3\\"A.png" OR name:"1\\"A.png"'] as $format => $expected) {
			$export = (new SelectionExport(new CsvEncoder()))->render('Set', $format, [3, 2, 1], [], $resolve, static fn () => self::fail());
			self::assertSame($expected, $export['content']);
		}
	}

	public function testReadFailureAbortsInsteadOfReturningPartialCsv(): void {
		$this->expectException(\RuntimeException::class);
		$this->expectExceptionMessage('Storage offline');
		(new SelectionExport(new CsvEncoder()))->render('Set', 'csv', [1], ['filename'],
			static fn () => throw new \RuntimeException('Storage offline'), static fn () => self::fail());
	}
}
