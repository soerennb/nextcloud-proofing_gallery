<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Share;

use OCA\ProofingGallery\AppInfo\Application;
use OCP\IURLGenerator;

/**
 * Server-rendered pages speak in the gallery's own type: the serif of its titles and the sans of its text.
 * The bundle writes these Latin subsets under fixed names, so the pages need no Vite manifest.
 */
final class PublicPageFonts {
	/** @return array{serif: string, serifExt: string, sans: string, sansExt: string} */
	public static function urls(IURLGenerator $urls): array {
		$url = static fn (string $file): string => $urls->linkTo(Application::APP_ID, 'css/fonts/' . $file);
		return [
			'serif' => $url('newsreader-latin-wght-normal.woff2'),
			'serifExt' => $url('newsreader-latin-ext-wght-normal.woff2'),
			'sans' => $url('geist-latin-wght-normal.woff2'),
			'sansExt' => $url('geist-latin-ext-wght-normal.woff2'),
		];
	}
}
