import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { guestUploadCount, useGuestUploads } from './useGuestUploads.ts'

const file = new File(['photo'], 'photo.jpg', { type: 'image/jpeg', lastModified: 1 })
const key = 'proofing-gallery-upload:token:photo.jpg:5:1'
const json = (data: object, status = 200) => new Response(JSON.stringify(data), { status })
function setup(request: (path: string, init?: RequestInit) => Promise<Response>) {
	let api!: ReturnType<typeof useGuestUploads>
	const wrapper = mount(defineComponent({ setup() { api = useGuestUploads({ token: 'token', nonce: () => 'nonce', request }); return () => null } }))
	return { api, wrapper }
}

describe('durable guest upload receipts', () => {
	beforeEach(() => { localStorage.clear() })
	it('does not duplicate or recount a completed upload after its finalize response was lost', async () => {
		localStorage.setItem(key, 'already-finished')
		const request = vi.fn().mockResolvedValue(json({ id: 'already-finished', status: 'awaiting_review', uploadedChunks: [], chunkSize: 5 }))
		const { api, wrapper } = setup(request)
		await api.upload([file])
		expect(request).toHaveBeenCalledTimes(1)
		expect(request.mock.calls[0][0]).toBe('uploads/already-finished')
		expect(localStorage.getItem(key)).toBe('already-finished')
		expect(api.sentCount.value).toBe(0)
		expect(api.known.value).toBe(1)
		wrapper.unmount()
	})
	it('restarts an expired session and retains the new completion receipt', async () => {
		localStorage.setItem(key, 'expired')
		const request = vi.fn().mockResolvedValueOnce(json({ message: 'Upload not found' }, 404))
			.mockResolvedValueOnce(json({ id: 'new-upload', chunkSize: 5, uploadedChunks: [] }, 201))
			.mockResolvedValueOnce(new Response(null, { status: 200 }))
			.mockResolvedValueOnce(json({ id: 'new-upload', filename: file.name, status: 'awaiting_review' }))
		const { api, wrapper } = setup(request)
		await api.upload([file])
		expect(request.mock.calls.map(call => call[0])).toEqual(['uploads/expired', 'uploads', 'uploads/new-upload/chunks/0', 'uploads/new-upload/finalize'])
		expect(localStorage.getItem(key)).toBe('new-upload')
		expect(guestUploadCount('token')).toBe(1)
		wrapper.unmount()
	})
	it('names the files that did not arrive and sends them when the connection returns', async () => {
		let offline = true
		const request = vi.fn(async (path: string) => {
			if (offline) throw new TypeError('Failed to fetch')
			if (path === 'uploads') return json({ id: 'one', chunkSize: 5, uploadedChunks: [] }, 201)
			return json({ id: 'one', status: 'awaiting_review' })
		})
		const { api, wrapper } = setup(request)
		await api.upload([file])
		expect(api.failures.value).toMatchObject([{ file, retry: true }])
		expect(api.failures.value[0].message).not.toContain('fetch')
		offline = false
		window.dispatchEvent(new Event('online'))
		await flushPromises()
		expect(api.failures.value).toEqual([])
		expect(api.sentCount.value).toBe(1)
		wrapper.unmount()
	})
	it('explains a refused file type without offering a useless retry', async () => {
		const { api, wrapper } = setup(async () => json({ code: 'upload_type', message: 'The declared media type is not supported' }, 422))
		await api.upload([file])
		expect(api.failures.value[0].message).not.toContain('declared')
		expect(api.retryable.value).toEqual([])
		wrapper.unmount()
	})
})
