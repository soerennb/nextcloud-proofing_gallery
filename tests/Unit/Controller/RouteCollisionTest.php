<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Tests\Unit\Controller;

use OCP\AppFramework\Http\Attribute\Route;
use PHPUnit\Framework\TestCase;
use ReflectionAttribute;
use ReflectionClass;

/**
 * The registration order of controllers depends on the file system. A placeholder that also matches
 * the fixed part of another route therefore breaks that route on some servers only.
 */
final class RouteCollisionTest extends TestCase {
	public function testNoPlaceholderMatchesTheFixedPartOfAnotherRoute(): void {
		$routes = $this->routes();
		self::assertNotEmpty($routes);
		$collisions = [];
		foreach ($routes as $name => $route) {
			foreach ($routes as $otherName => $other) {
				if ($name === $otherName || $route['key'] !== $other['key']) continue;
				// IDs are numeric; any other placeholder can hold text.
				$example = (string)preg_replace(['/\{\w*id\}/i', '/\{\w+\}/'], ['7', 'text'], $other['url']);
				if (preg_match($this->pattern($route['url'], $route['requirements']), $example) === 1) {
					$collisions[] = "$name also matches $otherName";
				}
			}
		}
		self::assertSame([], $collisions);
	}

	/** @return array<string, array{key: string, url: string, requirements: array<string, string>}> */
	private function routes(): array {
		$routes = [];
		foreach (glob(__DIR__ . '/../../../lib/Controller/*.php') ?: [] as $file) {
			/** @var class-string $class */
			$class = 'OCA\\ProofingGallery\\Controller\\' . basename($file, '.php');
			foreach ((new ReflectionClass($class))->getMethods() as $method) {
				foreach ($method->getAttributes(Route::class, ReflectionAttribute::IS_INSTANCEOF) as $index => $attribute) {
					$route = $attribute->newInstance()->toArray();
					$routes[$class . '::' . $method->getName() . '#' . $index] = [
						'key' => $attribute->getName() . ' ' . $route['verb'],
						'url' => $route['url'],
						'requirements' => $route['requirements'] ?? [],
					];
				}
			}
		}
		return $routes;
	}

	/** @param array<string, string> $requirements */
	private function pattern(string $url, array $requirements): string {
		$parts = preg_split('/\{(\w+)\}/', $url, -1, PREG_SPLIT_DELIM_CAPTURE) ?: [];
		$pattern = '';
		foreach ($parts as $index => $part) {
			$pattern .= $index % 2 === 0 ? preg_quote($part, '~') : '(?:' . ($requirements[$part] ?? '[^/]+') . ')';
		}
		return '~^' . $pattern . '$~';
	}
}
