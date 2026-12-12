import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, shallowRef } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePublicLiveUpdates } from './usePublicLiveUpdates.ts'
import type { PublicGalleryPage } from '../publicTypes.ts'

const page = { total: 1, items: [] } as unknown as PublicGalleryPage
function harness(preserveWindow = false, versionsOnly = false, mediaIds?: number[]) {
	const state = { enabled: true, busy: false, url: '/public/token/gallery?page=1', photoId: 42 as number | null }
	const apply = vi.fn(), applyVersions = vi.fn()
	const snapshot = shallowRef<PublicGalleryPage | undefined>(page)
	let live!: ReturnType<typeof usePublicLiveUpdates>
	const wrapper = mount(defineComponent({ setup() {
		live = usePublicLiveUpdates({ snapshot, preserveWindow: () => preserveWindow, enabled: () => state.enabled, busy: () => state.busy, url: () => state.url, photoId: () => state.photoId, apply, applyVersions, versionsOnly, interval: versionsOnly ? 30000 : undefined, mediaIds: () => mediaIds ?? [] })
		return () => null
	} }))
	return { state, apply, applyVersions, wrapper, snapshot, live }
}
beforeEach(() => {
	vi.useFakeTimers()
	Object.defineProperty(document, 'hidden', { configurable: true, value: false })
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('visible public kiosk updates', () => {
	it('focuses the selected photo and skips hidden/busy pages', async () => {
		const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => page })
		vi.stubGlobal('fetch', fetch)
		const { state, apply, wrapper } = harness()
		try {
			state.busy = true
			await vi.advanceTimersByTimeAsync(5000)
			expect(fetch).not.toHaveBeenCalled()
			state.busy = false
			await vi.advanceTimersByTimeAsync(5000)
			expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('focusId')).toBe('42')
			expect(new URL(String(fetch.mock.calls[0][0])).searchParams.has('mediaRefresh')).toBe(false)
			expect(apply).toHaveBeenCalledWith(page, 42)
			Object.defineProperty(document, 'hidden', { value: true })
			await vi.advanceTimersByTimeAsync(5000)
			expect(fetch).toHaveBeenCalledOnce()
		} finally { wrapper.unmount() }
	})
	it('discards a response if navigation changed while it was pending', async () => {
		let finish!: (value: unknown) => void
		vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finish = resolve })))
		const { state, apply, wrapper } = harness()
		try {
			await vi.advanceTimersByTimeAsync(5000)
			state.url = '/public/token/gallery?page=2'
			finish({ ok: true, json: async () => page })
			await vi.advanceTimersByTimeAsync(0)
			expect(apply).not.toHaveBeenCalled()
		} finally { wrapper.unmount() }
	})
	it('offers a refresh without discarding batches already read', async () => {
		const next = { ...page, total: 2 }
		const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => page })
			.mockResolvedValueOnce({ ok: true, json: async () => next })
		vi.stubGlobal('fetch', fetch)
		const { apply, wrapper, snapshot, live } = harness(true)
		try {
			await vi.advanceTimersByTimeAsync(5000)
			expect(new URL(String(fetch.mock.calls[0][0])).searchParams.has('focusId')).toBe(false)
			expect(live.updateAvailable.value).toBe(false)
			await vi.advanceTimersByTimeAsync(5000)
			expect(apply).not.toHaveBeenCalled()
			expect(live.updateAvailable.value).toBe(true)
			snapshot.value = next
			await nextTick()
			expect(live.updateAvailable.value).toBe(false)
		} finally { wrapper.unmount() }
	})
	it('aborts requests and removes timers on unmount', async () => {
		const fetch = vi.fn(() => new Promise(() => {}))
		vi.stubGlobal('fetch', fetch)
		const { wrapper } = harness()
		await vi.advanceTimersByTimeAsync(5000)
		const signal = (fetch.mock.calls[0] as unknown as [URL, { signal: AbortSignal }])[1].signal
		wrapper.unmount()
		expect(signal.aborted).toBe(true)
		await vi.advanceTimersByTimeAsync(10_000)
		expect(fetch).toHaveBeenCalledOnce()
	})
})

describe('public gallery version updates', () => {
	it('refreshes visible file versions through one deduplicated request per page without replacing the gallery', async () => {
		const first = { ...page, items: [{ id: 1, etag: 'new' }, { id: 2, etag: 'same' }], s: [] }
		const second = { ...page, items: [{ id: 201, etag: 'next' }], s: [] }
		const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => first }).mockResolvedValueOnce({ ok: true, json: async () => second })
		vi.stubGlobal('fetch', fetch)
		const { apply, applyVersions, wrapper } = harness(true, true, [1, 2, 2, 201])
		try {
			await vi.advanceTimersByTimeAsync(29999)
			expect(fetch).not.toHaveBeenCalled()
			await vi.advanceTimersByTimeAsync(1)
			expect(fetch).toHaveBeenCalledTimes(2)
			expect(fetch.mock.calls.map(call => new URL(String(call[0])).searchParams.get('focusId'))).toEqual(['1', '201'])
			expect(fetch.mock.calls[0][1]).toMatchObject({ cache: 'no-store' })
			expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('limit')).toBe('200')
			expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('mediaRefresh')).toBe('true')
			expect(apply).not.toHaveBeenCalled()
			expect(applyVersions).toHaveBeenCalledOnce()
			expect(applyVersions.mock.calls[0][0].items.map((item: { id: number }) => item.id)).toEqual([1, 2, 201])
		} finally { wrapper.unmount() }
	})

})

describe('live-gallery version windows and recovery', () => {
	it('refreshes visible live-gallery batches while comparing the original page for structural changes', async () => {
		const first = { ...page, total: 2, items: [{ id: 1, etag: 'same' }], s: [] } as unknown as PublicGalleryPage
		const visible = { ...page, items: [{ id: 201, etag: 'new' }], s: [] }
		const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => first })
			.mockResolvedValueOnce({ ok: true, json: async () => visible })
			.mockResolvedValueOnce({ ok: true, json: async () => ({ ...first, total: 3 }) })
			.mockResolvedValueOnce({ ok: true, json: async () => visible })
		vi.stubGlobal('fetch', fetch)
		const { apply, applyVersions, wrapper, snapshot, live } = harness(true, false, [201, 201])
		snapshot.value = first
		try {
			await vi.advanceTimersByTimeAsync(5000)
			expect(fetch).toHaveBeenCalledTimes(2)
			const urls = fetch.mock.calls.map(call => new URL(String(call[0])))
			expect(urls[0].searchParams.has('focusId')).toBe(false)
			expect(urls[0].searchParams.has('mediaRefresh')).toBe(false)
			expect(urls[0].searchParams.has('limit')).toBe(false)
			expect(urls[1].searchParams.get('focusId')).toBe('201')
			expect(urls[1].searchParams.get('mediaRefresh')).toBe('true')
			expect(urls[1].searchParams.get('limit')).toBe('200')
			expect(applyVersions.mock.calls[0][0].items.map((item: { id: number }) => item.id)).toEqual([1, 201])
			expect(apply).not.toHaveBeenCalled()
			expect(live.updateAvailable.value).toBe(false)
			await vi.advanceTimersByTimeAsync(5000)
			expect(live.updateAvailable.value).toBe(true)
		} finally { wrapper.unmount() }
	})
	it('keeps refreshing other visible images when a focused file was deleted', async () => {
		const next = { ...page, items: [{ id: 2, etag: 'new' }], s: [] }
		const fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 404 })
			.mockResolvedValueOnce({ ok: true, json: async () => next })
		vi.stubGlobal('fetch', fetch)
		const { apply, applyVersions, wrapper } = harness(false, true, [1, 2])
		try {
			await vi.advanceTimersByTimeAsync(30000)
			expect(fetch).toHaveBeenCalledTimes(2)
			expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get('focusId')).toBe('1')
			expect(new URL(String(fetch.mock.calls[1][0])).searchParams.has('focusId')).toBe(false)
			expect(applyVersions).toHaveBeenCalledWith(next)
			expect(apply).not.toHaveBeenCalled()
		} finally { wrapper.unmount() }
	})
	it('stops after the bounded fallback when the gallery itself is unavailable', async () => {
		const fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 })
		vi.stubGlobal('fetch', fetch)
		const { applyVersions, wrapper } = harness(false, true, [1, 2, 3])
		try {
			await vi.advanceTimersByTimeAsync(30000)
			expect(fetch).toHaveBeenCalledTimes(2)
			expect(applyVersions).not.toHaveBeenCalled()
		} finally { wrapper.unmount() }
	})
	it('discards a stale live response after a foreground reload', async () => {
		let finish!: (value: unknown) => void
		vi.stubGlobal('fetch', vi.fn(() => new Promise(resolve => { finish = resolve })))
		const { apply, applyVersions, wrapper, snapshot } = harness(false, false, [42])
		try {
			await vi.advanceTimersByTimeAsync(30000)
			snapshot.value = { ...page, total: 2 }
			finish({ ok: true, json: async () => page })
			await vi.advanceTimersByTimeAsync(0)
			expect(apply).not.toHaveBeenCalled()
			expect(applyVersions).not.toHaveBeenCalled()
		} finally { wrapper.unmount() }
	})
	it('does not overwrite a newer foreground snapshot or overlap a pending version refresh', async () => {
		let finish!: (value: unknown) => void
		const fetch = vi.fn(() => new Promise(resolve => { finish = resolve }))
		vi.stubGlobal('fetch', fetch)
		const { applyVersions, wrapper, snapshot } = harness(false, true, [42])
		try {
			await vi.advanceTimersByTimeAsync(90000)
			expect(fetch).toHaveBeenCalledOnce()
			snapshot.value = { ...page, total: 2 }
			finish({ ok: true, json: async () => page })
			await vi.advanceTimersByTimeAsync(0)
			expect(applyVersions).not.toHaveBeenCalled()
		} finally { wrapper.unmount() }
	})

})
