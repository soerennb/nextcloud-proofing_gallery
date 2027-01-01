import { showError } from '@nextcloud/dialogs'
import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { useOwnerUploadQueue } from './useOwnerUploadQueue.ts'

vi.mock('@nextcloud/dialogs', () => ({ showError: vi.fn(), showInfo: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@nextcloud/l10n', () => ({ t: (app: string, text: string) => text }))
vi.mock('../services/uploadConflictResolver.ts', () => ({ resolveOwnerUploadSelection: vi.fn() }))
vi.mock('../services/ownerUploadApi.ts', () => ({ ownerUploadConcurrency: () => 2, prepareOwnerUploadSessions: vi.fn(), uploadGalleryMedia: vi.fn() }))
import { resolveOwnerUploadSelection } from '../services/uploadConflictResolver.ts'
import { prepareOwnerUploadSessions, uploadGalleryMedia } from '../services/ownerUploadApi.ts'

describe('fixed upload destinations', () => {
	it('retains the original folder after navigation, including manual retry', async () => {
		const file = new File(['image'], 'image.jpg', { type: 'image/jpeg' })
		vi.mocked(resolveOwnerUploadSelection).mockResolvedValue(new Map([[file, { conflict: 'rename' }]]))
		vi.mocked(prepareOwnerUploadSessions).mockResolvedValue([{ id: 'upload-1', state: 'pending', chunkSize: 5, chunks: 1, uploadedChunks: [] }])
		let queue!: ReturnType<typeof useOwnerUploadQueue>
		let path = 'original'
		let galleryId = 7
		const wrapper = mount(defineComponent({ setup() { queue = useOwnerUploadQueue({ gallery: () => ({ id: galleryId, ownerUid: 'owner', title: 'Gallery' }), path: () => path, changed: vi.fn(), reload: async () => {} }); return () => null } }))
		vi.mocked(uploadGalleryMedia).mockRejectedValueOnce({ response: { status: 422 } }).mockResolvedValueOnce(null)
		const upload = queue.uploadFiles([file])
		path = 'other-folder'
		galleryId = 8
		await upload
		expect(uploadGalleryMedia).toHaveBeenCalledTimes(1)
		expect(queue.uploadQueue.value[0].target.path).toBe('original')
		await queue.retryUpload(queue.uploadQueue.value[0])
		expect(vi.mocked(uploadGalleryMedia).mock.calls.map(call => call[2])).toEqual(['original', 'original'])
		expect(vi.mocked(uploadGalleryMedia).mock.calls.map(call => call[0])).toEqual([7, 7])
		wrapper.unmount()
	})
})

it('keeps each directory upload path while preparing and running bounded workers', async () => {
	const first = new File(['first'], 'first.jpg')
	const second = new File(['second'], 'second.jpg')
	vi.mocked(prepareOwnerUploadSessions).mockResolvedValue([{ id: 'first', state: 'pending', chunkSize: 5, chunks: 1, uploadedChunks: [] }, { id: 'second', state: 'pending', chunkSize: 5, chunks: 1, uploadedChunks: [] }])
	vi.mocked(uploadGalleryMedia).mockResolvedValue(null)
	let queue!: ReturnType<typeof useOwnerUploadQueue>
	const wrapper = mount(defineComponent({ setup() { queue = useOwnerUploadQueue({ gallery: () => ({ id: 19, ownerUid: 'owner', title: 'Event' }), path: () => '', changed: vi.fn(), reload: async () => {} }); return () => null } }))
	await queue.uploadEntries([{ file: first, path: 'Client A', resolution: { conflict: 'rename' } }, { file: second, path: 'Client B', resolution: { conflict: 'rename' } }])
	expect(queue.uploadQueue.value.map(item => item.target.path)).toEqual(['Client A', 'Client B'])
	expect(vi.mocked(prepareOwnerUploadSessions).mock.lastCall?.[1].map(entry => entry.path)).toEqual(['Client A', 'Client B'])
	expect(vi.mocked(uploadGalleryMedia).mock.calls.slice(-2).map(call => call[2])).toEqual(['Client A', 'Client B'])
	wrapper.unmount()
})

describe('upload and refresh failures', () => {
	it.each(['initial', 'manual retry'])('keeps the file uploaded when the %s refresh fails', async phase => {
		vi.clearAllMocks()
		const file = new File(['image'], 'photo.jpg')
		const reload = vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(undefined)
		const changed = vi.fn()
		const session = { id: 'one', state: 'pending' as const, chunkSize: 5, chunks: 1, uploadedChunks: [] }
		vi.mocked(prepareOwnerUploadSessions).mockResolvedValue([session])
		if (phase === 'manual retry') vi.mocked(uploadGalleryMedia).mockRejectedValueOnce({ response: { status: 422 } })
		vi.mocked(uploadGalleryMedia).mockResolvedValueOnce({ id: 1 } as Awaited<ReturnType<typeof uploadGalleryMedia>>)
		let queue!: ReturnType<typeof useOwnerUploadQueue>
		const wrapper = mount(defineComponent({
			setup() {
				queue = useOwnerUploadQueue({ gallery: () => ({ id: 9, ownerUid: 'owner', title: 'Event' }), path: () => '', changed, reload })
				return () => null
			},
		}))
		await queue.uploadEntries([{ file, path: 'Folder', resolution: { conflict: 'rename' } }])
		const item = queue.uploadQueue.value[0]
		if (phase === 'manual retry') {
			expect(item.state).toBe('failed')
			expect(reload).not.toHaveBeenCalled()
			await queue.retryUpload(item)
		}
		expect(item.state).toBe('done')
		expect(queue.refreshFailed.value).toBe(true)
		expect(showError).not.toHaveBeenCalledWith(expect.stringContaining('prepared'))
		await queue.retryUpload(item)
		await queue.retryRefresh()
		expect(queue.refreshFailed.value).toBe(false)
		expect(reload).toHaveBeenCalledTimes(2)
		expect(changed).toHaveBeenCalledTimes(1)
		expect(uploadGalleryMedia).toHaveBeenCalledTimes(phase === 'initial' ? 1 : 2)
		wrapper.unmount()
	})

	it('reports a preparation failure without starting a transfer or a reload', async () => {
		vi.clearAllMocks()
		const reload = vi.fn()
		vi.mocked(prepareOwnerUploadSessions).mockRejectedValueOnce(new Error('No session'))
		let queue!: ReturnType<typeof useOwnerUploadQueue>
		const wrapper = mount(defineComponent({
			setup() {
				queue = useOwnerUploadQueue({ gallery: () => ({ id: 9, ownerUid: 'owner', title: 'Event' }), path: () => '', changed: vi.fn(), reload })
				return () => null
			},
		}))
		await queue.uploadEntries([{ file: new File(['image'], 'photo.jpg'), path: '', resolution: { conflict: 'rename' } }])
		expect(queue.uploadQueue.value[0].state).toBe('failed')
		expect(queue.refreshFailed.value).toBe(false)
		expect(showError).toHaveBeenCalledWith(expect.stringContaining('prepared'))
		expect(uploadGalleryMedia).not.toHaveBeenCalled()
		expect(reload).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})
