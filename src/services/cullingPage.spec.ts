import { describe, expect, it, vi } from 'vitest'
import type { IndexedMediaItem } from '../types.ts'
import { fetchCullingPage, restoreCullingRange } from './cullingPage.ts'
import { fetchIndexedMedia } from './galleryApi.ts'
vi.mock('./galleryApi.ts', () => ({ fetchIndexedMedia: vi.fn() }))

describe('culling cursor recovery', () => {
	it('restarts at the first page after an invalidated continuation', async () => {
		vi.mocked(fetchIndexedMedia).mockRejectedValueOnce({ response: { status: 422 } }).mockResolvedValueOnce({ items: [], total: 0, nextCursor: null, previousCursor: null })
		const signal = new AbortController().signal
		expect((await fetchCullingPage(5, 'stale', signal, 'capturedAt', 'desc', { ownerRating: 5, fileIds: [89] })).reset).toBe(true)
		expect(fetchIndexedMedia).toHaveBeenLastCalledWith(5, 200, null, '', signal, 'capturedAt', 'desc', { ownerRating: 5, fileIds: [89] })
	})
	it('preserves network failures instead of silently changing pages', async () => {
		vi.mocked(fetchIndexedMedia).mockRejectedValueOnce(new Error('offline'))
		await expect(fetchCullingPage(5, 'cursor', new AbortController().signal, 'name', 'asc')).rejects.toThrow('offline')
	})
})

it('recovers the loaded range including a selected photo pushed past the page boundary', async () => {
	const page = (id: number) => ({
		items: [{ id } as IndexedMediaItem],
		total: 4,
		nextCursor: String(id + 1),
		previousCursor: null,
	})
	const next = vi.fn(async (cursor: string) => page(Number(cursor)))
	const result = await restoreCullingRange(page(1), 2, [1, null, 3], next)
	expect(result.batch.map(item => item.id)).toEqual([1, 2, 3])
	expect(result.page.nextCursor).toBe('4')
	expect(next).toHaveBeenCalledTimes(2)
})
