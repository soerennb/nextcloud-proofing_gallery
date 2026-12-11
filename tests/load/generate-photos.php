<?php
// Writes synthetic 24 MP JPEGs (6000x4000, gradients with detail so they compress like photos)
// for the capacity stack: php generate-photos.php <directory> <count>
[$_, $dir, $count] = $argv + [null, null, '300'];
if (!is_dir($dir)) mkdir($dir, 0775, true);
mt_srand(42);
for ($n = 1; $n <= (int)$count; $n++) {
	$path = sprintf('%s/event-%04d.jpg', $dir, $n);
	if (is_file($path)) continue;
	$small = imagecreatetruecolor(600, 400);
	[$r, $g, $b] = [mt_rand(30, 220), mt_rand(30, 220), mt_rand(30, 220)];
	for ($y = 0; $y < 400; $y++) {
		for ($x = 0; $x < 600; $x++) {
			$v = (int)(40 * sin(($x + $n * 13) / 37) + 40 * cos(($y - $n * 7) / 23)) + mt_rand(-18, 18);
			imagesetpixel($small, $x, $y, (max(0, min(255, $r + $v)) << 16) | (max(0, min(255, $g + intdiv($v, 2))) << 8) | max(0, min(255, $b - $v)));
		}
	}
	$image = imagecreatetruecolor(6000, 4000);
	imagecopyresampled($image, $small, 0, 0, 0, 0, 6000, 4000, 600, 400);
	for ($i = 0; $i < 60000; $i++) {
		imagesetpixel($image, mt_rand(0, 5999), mt_rand(0, 3999), mt_rand(0, 0xffffff));
	}
	imagejpeg($image, $path, 88);
}
