<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Service;

use OCP\Files\File;

final class SelectionExport {
	public function __construct(private CsvEncoder $csv) {
	}

	/**
	 * @param list<int> $fileIds
	 * @param list<string> $fields
	 * @param callable(int):?File $resolve Returns null only for removed photos.
	 * @param callable(array<int,File>):list<list<string>> $rows
	 * @return array{content:string,filename:string,mimeType:string}
	 */
	public function render(string $name, string $format, array $fileIds, array $fields, callable $resolve, callable $rows): array {
		if (!in_array($format, ['csv', 'preview', 'search', 'plain'], true)) throw new \InvalidArgumentException('Unknown export format');
		$files = [];
		foreach (array_unique($fileIds) as $id) {
			$file = $resolve($id);
			if ($file !== null) $files[$id] = $file;
		}
		$base = preg_replace('/[^a-z0-9._-]+/i', '-', $name) ?: 'selection';
		if ($format === 'csv' || $format === 'preview') {
			$content = "\xEF\xBB\xBF" . $this->csv->encode([$fields, ...$rows($files)]);
			return ['content' => $content, 'filename' => $base . ($format === 'preview' ? '-preview.csv' : '.csv'), 'mimeType' => 'text/csv; charset=utf-8'];
		}
		$names = array_map(static fn (File $file): string => $file->getName(), $files);
		if ($format === 'search') {
			$terms = array_map(static fn (string $name): string => 'name:"' . str_replace('"', '\\"', $name) . '"', $names);
			return ['content' => implode(' OR ', $terms), 'filename' => $base . '-search.txt', 'mimeType' => 'text/plain'];
		}
		return ['content' => implode("\n", $names) . "\n", 'filename' => $base . '.txt', 'mimeType' => 'text/plain'];
	}
}
