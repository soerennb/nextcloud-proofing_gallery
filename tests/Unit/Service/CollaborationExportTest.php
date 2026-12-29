<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Service;

use OCA\ProofingGallery\Service\CsvEncoder;
use PHPUnit\Framework\TestCase;

final class CollaborationExportTest extends TestCase {
	public function testCsvUsesRfc4180QuotingAndCrlfForEdgeCases(): void {
		$content = (new CsvEncoder())->encode([
			['filename', 'comment'],
			['portrait, final.jpg', "Client said \"yes\"\nSecond line"],
		]);

		self::assertSame(
			"\"filename\",\"comment\"\r\n\"portrait, final.jpg\",\"Client said \"\"yes\"\"\nSecond line\"\r\n",
			$content,
		);
	}

	public function testCellsFromGuestsNeverRunAsFormulas(): void {
		$content = (new CsvEncoder())->encode([
			['=1+1', '+49 170 1', '-2', '@SUM(A1)', ' =1', "\t=1", 'a=b', '-x'],
		]);

		self::assertSame("\"'=1+1\",\"'+49 170 1\",\"-2\",\"'@SUM(A1)\",\"' =1\",\"'\t'=1\",\"a=b\",\"'-x\"\r\n", $content);
	}

	public function testFormulasAfterASemicolonStayInertInLocalesThatSplitThere(): void {
		self::assertSame(
			"\"x;'=1+1;-) ok\",\"List:\n- one\n'=1\"\r\n",
			(new CsvEncoder())->encode([['x;=1+1;-) ok', "List:\n- one\n=1"]]),
		);
	}

	public function testVerbatimColumnsStayExact(): void {
		self::assertSame("\"'=a\",\"-Pin\"\r\n", (new CsvEncoder())->encode([['=a', '-Pin']], [1]));
	}
}
