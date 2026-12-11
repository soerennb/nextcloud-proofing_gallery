import { beforeEach, describe, expect, it, vi } from 'vitest'

const { listen } = vi.hoisted(() => ({ listen: vi.fn() }))
vi.mock('@nextcloud/notify_push', () => ({ listen }))
beforeEach(() => { vi.resetModules(); listen.mockReset(); listen.mockReturnValue(true) })

describe('gallery push isolation', () => {
	it('uses one namespaced listener, filters gallery IDs, and disposes only the intended subscriber', async () => {
		const { subscribeGalleryChanges, GALLERY_CHANGED_EVENT } = await import('./galleryChangePush.ts')
		const first = vi.fn(), second = vi.fn()
		let currentGallery = 7
		const a = subscribeGalleryChanges(() => currentGallery, first)
		subscribeGalleryChanges(() => 8, second)
		expect(a.available).toBe(true)
		expect(listen).toHaveBeenCalledOnce()
		expect(listen.mock.calls[0]![0]).toBe('proofing_gallery:changed')
		const receive = listen.mock.calls[0]![1] as (event: string, body: unknown) => void
		receive('notify_file', { galleryId: 7, kind: 'comments' })
		receive(GALLERY_CHANGED_EVENT, { galleryId: 8, kind: 'comments' })
		expect(first).not.toHaveBeenCalled()
		expect(second).toHaveBeenCalledOnce()
		currentGallery = 9
		receive(GALLERY_CHANGED_EVENT, { galleryId: 7, kind: 'comments' })
		receive(GALLERY_CHANGED_EVENT, { galleryId: 9, kind: 'read' })
		expect(first).toHaveBeenCalledExactlyOnceWith({ galleryId: 9, kind: 'read' })
		a.dispose()
		receive(GALLERY_CHANGED_EVENT, { galleryId: 9, kind: 'comments' })
		receive(GALLERY_CHANGED_EVENT, { galleryId: 8, kind: 'comments' })
		expect(first).toHaveBeenCalledOnce()
		expect(second).toHaveBeenCalledTimes(2)
	})

	it('rejects malformed or unrelated messages without interrupting another subscriber', async () => {
		const { subscribeGalleryChanges, GALLERY_CHANGED_EVENT } = await import('./galleryChangePush.ts')
		subscribeGalleryChanges(() => 7, () => { throw new Error('A stale view failed') })
		const refresh = vi.fn()
		subscribeGalleryChanges(() => 7, refresh)
		const receive = listen.mock.calls[0]![1] as (event: string, body: unknown) => void
		for (const body of [null, 'x', {}, { galleryId: '7', kind: 'comments' }, { galleryId: 7, kind: 'notify_file' }]) receive(GALLERY_CHANGED_EVENT, body)
		expect(refresh).not.toHaveBeenCalled()
		expect(() => receive(GALLERY_CHANGED_EVENT, { galleryId: 7, kind: 'comments' })).not.toThrow()
		expect(refresh).toHaveBeenCalledOnce()
	})

	it('reports an unavailable native channel so normal refreshes remain enabled', async () => {
		listen.mockReturnValue(false)
		const { subscribeGalleryChanges } = await import('./galleryChangePush.ts')
		expect(subscribeGalleryChanges(() => 7, vi.fn()).available).toBe(false)
	})
})
