<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

final class CsvEncoder {
	/**
	 * Cells a spreadsheet would run as a formula get a leading apostrophe, because names, comments
	 * and selection titles come from guests. Columns that must stay exact, such as a PIN, are listed in $verbatimColumns.
	 *
	 * @param list<list<string>> $rows
	 * @param list<int> $verbatimColumns
	 */
	public function encode(array $rows, array $verbatimColumns = []): string {
		return implode('', array_map(static function (array $row) use ($verbatimColumns): string {
			return implode(',', array_map(
				static fn (string $value, int $column): string => '"' . str_replace('"', '""', in_array($column, $verbatimColumns, true) ? $value : self::inert($value)) . '"',
				$row,
				array_keys($row),
			)) . "\r\n";
		}, $rows));
	}

	private static function inert(string $value): string {
		// A spreadsheet that splits at semicolons starts new cells inside a value, too.
		$value = preg_replace('/([;\t\r\n]\s*)(?=[=@]|[+\-][^\s)])/', "$1'", $value) ?? $value;
		return preg_match('/^\s*[=+\-@]|^[\t\r\n]/', $value) === 1 && !is_numeric($value) ? "'" . $value : $value;
	}
}
