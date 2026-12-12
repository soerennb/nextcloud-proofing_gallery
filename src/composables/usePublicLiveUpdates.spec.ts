import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, shallowRef } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { usePublicLiveUpdates } from './usePublicLiveUpdates.ts'
import type { PublicGalleryPage } from '../publicTypes.ts'

const page = { total: 1, items: [] } as unknown as PublicGalleryPage
function harness(preserveWindow = false) {
	const state = { enabled: true, busy: false, url: '/public/token/gallery?page=1', photoId: 42 as number | null }
	const apply = vi.fn(), applyVersions = vi.fn()
	const snapshot = shallowRef<PublicGalleryPage | undefined>(page)
	let live!: ReturnType<typeof usePublicLiveUpdates>
	const wrapper = mount(defineComponent({ setup() {
		live = usePublicLiveUpdates({ snapshot, preserveWindow: () => preserveWindow, enabled: () => state.enabled, busy: () => state.busy, url: () => state.url, photoId: () => state.photoId, apply, applyVersions })
		return () => null
	} }))
	return { state, apply, applyVersions, wrapper, snapshot, live }
}
describe('visible public kiosk updates', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		Object.defineProperty(document, 'hidden', { configurable: true, value: false })
	})
	afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })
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

	it('takes replaced versions into the loaded window and still reports new photos', async () => {
		const first = { total: 1, items: [{ id: 1, etag: 'old' }] } as unknown as PublicGalleryPage
		const replaced = { total: 2, items: [{ id: 1, etag: 'new' }, { id: 2, etag: 'x' }] } as unknown as PublicGalleryPage
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => replaced }))
		const { apply, applyVersions, wrapper, snapshot, live } = harness(true)
		snapshot.value = first
		// The merge replaces the snapshot; the structural change found afterwards must survive it.
		applyVersions.mockImplementation(() => { snapshot.value = { ...first, items: [{ id: 1, etag: 'new' }] } as unknown as PublicGalleryPage })
		try {
			await vi.advanceTimersByTimeAsync(5000)
			expect(applyVersions).toHaveBeenCalledWith(replaced)
			expect(apply).not.toHaveBeenCalled()
			expect(live.updateAvailable.value).toBe(true)
		} finally { wrapper.unmount() }
	})
})
