import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Gallery, MediaItem } from '../types.ts'
import { useOwnerCommentReview } from './useOwnerCommentReview.ts'

const { showError, acknowledge, get, put, subscribe, refreshBadges } = vi.hoisted(() => ({ showError: vi.fn(), acknowledge: vi.fn<() => Promise<boolean>>(), get: vi.fn(), put: vi.fn(), subscribe: vi.fn(), refreshBadges: vi.fn(async () => {}) }))
vi.mock('@nextcloud/dialogs', () => ({ showError }))
vi.mock('@nextcloud/router', () => ({ generateOcsUrl: (path: string) => path }))
vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string) => text }))
vi.mock('@nextcloud/axios', () => ({ default: { get, put } }))
vi.mock('../services/galleryChangePush.ts', () => ({ subscribeGalleryChanges: subscribe }))
vi.mock('./useCommentBadges.ts', () => ({ useCommentBadges: (options: { subscribe(refresh: () => void): unknown }) => {
	options.subscribe(refreshBadges)
	return { badges: ref({}), refreshBadges, markCommentsRead: acknowledge }
} }))

beforeEach(() => {
	showError.mockClear(); refreshBadges.mockClear()
	get.mockReset().mockResolvedValue({ data: { comments: [] } })
	put.mockReset().mockResolvedValue({ data: {} })
	acknowledge.mockReset().mockResolvedValue(true)
	subscribe.mockReset().mockReturnValue({ available: false, dispose: () => {} })
})

describe('owner comment review lifetime', () => {
	it('refreshes a resolved thread without changing message receipts and ignores late data after closing', async () => {
		let review!: ReturnType<typeof useOwnerCommentReview>
		const image = { id: 10, folder: false, mimeType: 'image/jpeg' } as MediaItem
		const gallery = { id: 7, permissions: { role: 'owner' }, settings: { mode: 'collaboration', review: { comments: true } } } as Gallery
		const wrapper = mount(defineComponent({ setup() {
			review = useOwnerCommentReview(ref(gallery), ref([image]))
			return () => null
		} }))
		await review.openImage(image)
		get.mockResolvedValueOnce({ data: { comments: [{ id: 1, resolvedAt: 123 }] } })
		expect(await review.setThreadResolved(10, 1, true)).toBe(true)
		expect(put).toHaveBeenCalledWith('/apps/proofing_gallery/api/v1/galleries/7/media/10/threads/1/resolution', { resolved: true })
		expect(review.state.value?.comments[0]?.resolvedAt).toBe(123)
		expect(refreshBadges).toHaveBeenCalledOnce()
		expect(acknowledge).toHaveBeenCalledOnce()
		let finish!: (value: unknown) => void
		get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
		const restoring = review.setThreadResolved(10, 1, false)
		await flushPromises()
		review.close()
		finish({ data: { comments: [{ id: 1, resolvedAt: null }] } })
		await restoring
		expect(review.state.value).toBeNull()
		expect(await review.setThreadResolved(10, 1, true)).toBe(false)
		wrapper.unmount()
	})

	it('keeps a late push refresh from replacing a completed resolution', async () => {
		let pushed!: () => void
		subscribe.mockImplementation((_id, callback) => { pushed = () => callback({ galleryId: 7, kind: 'comments' }); return { available: true, dispose: () => {} } })
		let review!: ReturnType<typeof useOwnerCommentReview>
		const image = { id: 10, folder: false, mimeType: 'image/jpeg' } as MediaItem
		const gallery = { id: 7, permissions: { role: 'owner' }, settings: { mode: 'collaboration', review: { comments: true } } } as Gallery
		const wrapper = mount(defineComponent({ setup() { review = useOwnerCommentReview(ref(gallery), ref([image])); return () => null } }))
		await review.openImage(image)
		let finish!: (value: unknown) => void
		get.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
		pushed()
		await flushPromises()
		get.mockResolvedValueOnce({ data: { comments: [{ id: 1, resolvedAt: 123 }] } })
		expect(await review.setThreadResolved(10, 1, true)).toBe(true)
		finish({ data: { comments: [{ id: 1, resolvedAt: null }] } })
		await flushPromises()
		expect(review.state.value?.comments[0]?.resolvedAt).toBe(123)
		expect(acknowledge).toHaveBeenCalledOnce()
		wrapper.unmount()
	})

	it('loads pushed comments without marking later arrivals read', async () => {
		let pushed!: (change: { galleryId: number; kind: 'comments' | 'read' }) => void
		subscribe.mockImplementation((_id, callback) => { pushed = callback; return { available: true, dispose: () => {} } })
		const comments = (ids: number[]) => ids.map(id => ({ id, fileId: 10, deletedAt: null }))
		get.mockResolvedValueOnce({ data: { comments: comments([1]) } }).mockResolvedValueOnce({ data: { comments: comments([1, 2]) } })
		let review!: ReturnType<typeof useOwnerCommentReview>
		const image = { id: 10, folder: false, mimeType: 'image/jpeg' } as MediaItem
		const gallery = { id: 7, permissions: { role: 'owner' }, settings: { mode: 'collaboration', review: { comments: true } } } as Gallery
		const wrapper = mount(defineComponent({ setup() {
			review = useOwnerCommentReview(ref(gallery), ref([image]))
			return () => null
		} }))
		await review.openImage(image)
		expect(acknowledge).toHaveBeenCalledExactlyOnceWith(10, [1])
		pushed({ galleryId: 7, kind: 'comments' })
		await flushPromises()
		expect(review.state.value?.comments.map(comment => comment.id)).toEqual([1, 2])
		expect(acknowledge).toHaveBeenCalledOnce()
		pushed({ galleryId: 7, kind: 'read' })
		await flushPromises()
		expect(get).toHaveBeenCalledTimes(2)
		wrapper.unmount()
	})

	it('does not show a late read-error toast after the viewer closes', async () => {
		let finish!: (value: boolean) => void
		acknowledge.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
		showError.mockClear()
		let review!: ReturnType<typeof useOwnerCommentReview>
		const image = { id: 10, folder: false, mimeType: 'image/jpeg' } as MediaItem
		const gallery = { id: 7, permissions: { role: 'owner' }, settings: { mode: 'collaboration', review: { comments: true } } } as Gallery
		const wrapper = mount(defineComponent({ setup() {
			review = useOwnerCommentReview(ref(gallery), ref([image]))
			return () => null
		} }))
		const opening = review.openImage(image)
		await flushPromises()
		review.close()
		finish(false)
		await opening
		expect(showError).not.toHaveBeenCalled()
		expect(review.state.value).toBeNull()
		wrapper.unmount()
	})
})
