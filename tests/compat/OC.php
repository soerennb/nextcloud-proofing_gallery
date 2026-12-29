<?php

declare(strict_types=1);

// The server's root is only known inside Nextcloud. Unit tests run without its files, so nothing exists below this path.
if (!class_exists('OC', false)) {
	class OC {
		public static string $SERVERROOT = '/nonexistent-nextcloud-root';
	}
}
