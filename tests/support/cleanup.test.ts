import { describe, expect, it, vi } from 'vitest'
import { retryIdempotent, withCleanup } from './cleanup.ts'

const reset = () => Object.assign(new Error('apiRequestContext.delete: read ECONNRESET'), { code: 'ECONNRESET' })

describe('retryIdempotent', () => {
	it('retries a transient network reset within its budget', async () => {
		const step = vi.fn().mockRejectedValueOnce(reset()).mockResolvedValueOnce('deleted')
		await expect(retryIdempotent(step, 3, 0)).resolves.toBe('deleted')
		expect(step).toHaveBeenCalledTimes(2)
	})

	it('gives up after the bounded number of attempts', async () => {
		const step = vi.fn().mockRejectedValue(reset())
		await expect(retryIdempotent(step, 3, 0)).rejects.toThrow('ECONNRESET')
		expect(step).toHaveBeenCalledTimes(3)
	})

	it('does not retry permanent failures', async () => {
		const step = vi.fn().mockRejectedValue(new Error('Expected 200, received 500'))
		await expect(retryIdempotent(step, 3, 0)).rejects.toThrow('received 500')
		expect(step).toHaveBeenCalledTimes(1)
	})
})

describe('withCleanup', () => {
	it('keeps the primary failure when cleanup also fails', async () => {
		const report = vi.fn()
		const primary = new Error('expect(likeAttempts).toBe(2) received 1')
		await expect(withCleanup(() => Promise.reject(primary), () => [() => Promise.reject(new Error('cleanup broke'))], report)).rejects.toBe(primary)
		expect(report).toHaveBeenCalledWith(expect.stringContaining('cleanup broke'))
	})

	it('fails a passing test when cleanup fails permanently', async () => {
		await expect(withCleanup(() => Promise.resolve('ok'), () => [() => Promise.reject(new Error('cleanup broke'))], vi.fn())).rejects.toThrow('cleanup broke')
	})

	it('runs every cleanup step even after one fails', async () => {
		const later = vi.fn().mockResolvedValue(undefined)
		await expect(withCleanup(() => Promise.resolve('ok'), () => [() => Promise.reject(new Error('first')), later], vi.fn())).rejects.toThrow('first')
		expect(later).toHaveBeenCalledOnce()
	})
})
