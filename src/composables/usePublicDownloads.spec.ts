import { ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { usePublicDownloads } from './usePublicDownloads.ts'

vi.mock('../domain/publicGalleryActions.ts', () => ({ triggerPublicDownload: vi.fn() }))
import { triggerPublicDownload } from '../domain/publicGalleryActions.ts'

function downloads() {
	const closePanel = vi.fn()
	return { closePanel, state: usePublicDownloads({ endpoint: path => `/public/token/${path}`, selectedIds: ref([1, 2]), closePanel }) }
}

afterEach(() => {
	vi.unstubAllGlobals()
	vi.clearAllMocks()
})

describe('archive download slots', () => {
	it('starts a selection download when a slot is free', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ busy: false })))
		const { state } = downloads()
		await state.downloadSelection('/public/token/download/selection?fileIds=1,2')
		expect(fetch).toHaveBeenCalledWith('/public/token/download/slots', expect.anything())
		expect(triggerPublicDownload).toHaveBeenCalledWith('/public/token/download/selection?fileIds=1,2', false)
		expect(state.error.value).toBe('')
	})

	it('explains instead of leaving the gallery when every slot is in use', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ busy: true })))
		const { state, closePanel } = downloads()
		await state.downloadSelection('/public/token/download/selection?fileIds=1,2')
		expect(triggerPublicDownload).not.toHaveBeenCalled()
		expect(closePanel).toHaveBeenCalled()
		expect(state.error.value).toContain('Several downloads of this gallery are running right now')
	})

	it('does not block the download when the check itself fails', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')))
		const { state } = downloads()
		await state.downloadSelection('/public/token/download/selection')
		expect(triggerPublicDownload).toHaveBeenCalled()
	})

	it('reports a busy whole-gallery download from its status', async () => {
		vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ available: true, busy: true, reason: null, fileCount: 3, totalBytes: 10, maxFiles: 10, maxBytes: 100 })))
		const { state } = downloads()
		await state.downloadEntireGallery()
		expect(triggerPublicDownload).not.toHaveBeenCalled()
		expect(state.error.value).toContain('Several downloads of this gallery are running right now')
	})
})
