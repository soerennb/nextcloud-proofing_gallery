/**
 * Cleanup for end-to-end tests that must neither hide nor invent failures.
 *
 * Cleanup steps are idempotent (deleting a gallery twice is harmless), so a transient
 * network reset is retried a bounded number of times. A cleanup that still fails is
 * reported, but it never replaces the error that made the test itself fail.
 */

const TRANSIENT = /ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|socket hang up|other side closed/i

export function isTransientNetworkError(error: unknown): boolean {
	return error instanceof Error && (TRANSIENT.test(error.message) || TRANSIENT.test(String((error as { code?: unknown }).code ?? '')))
}

/** Runs an idempotent cleanup step, retrying only transient network errors. */
export async function retryIdempotent<T>(step: () => Promise<T>, attempts = 3, delayMs = 250): Promise<T> {
	for (let attempt = 1; ; attempt++) {
		try {
			return await step()
		} catch (error) {
			if (attempt >= attempts || !isTransientNetworkError(error)) {
				throw error
			}
			await new Promise((resolve) => setTimeout(resolve, delayMs * attempt))
		}
	}
}

/**
 * Runs the test body, then every cleanup step. The body's error wins: cleanup errors are
 * then only reported through `report`. Without a body error the first cleanup error fails.
 */
export async function withCleanup<T>(
	body: () => Promise<T>,
	cleanups: () => Array<() => Promise<unknown>>,
	report: (message: string) => void = (message) => console.warn(message),
): Promise<T> {
	let primary: { error: unknown } | null = null
	let result: T | undefined
	try {
		result = await body()
	} catch (error) {
		primary = { error }
	}
	let cleanupError: { error: unknown } | null = null
	for (const step of cleanups()) {
		try {
			await retryIdempotent(step)
		} catch (error) {
			if (primary) {
				report(`Cleanup failed after the test had already failed: ${error instanceof Error ? error.message : String(error)}`)
			} else {
				cleanupError ??= { error }
			}
		}
	}
	if (primary) {
		throw primary.error
	}
	if (cleanupError) {
		throw cleanupError.error
	}
	return result as T
}
