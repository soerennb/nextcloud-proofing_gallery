import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Gallery, MediaItem } from '../types.ts'
import { useOwnerCommentReview } from './useOwnerCommentReview.ts'

const { get, post, subscribe } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(async () => ({})), subscribe: vi.fn() }))
vi.mock('@nextcloud/axios', () => ({ default: { get, post } }))
vi.mock('@nextcloud/router', () => ({ generateOcsUrl: (url: string) => url }))
vi.mock('@nextcloud/dialogs', () => ({ showError: vi.fn() }))
vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string) => text }))
vi.mock('../services/galleryChangePush.ts', () => ({ subscribeGalleryChanges: subscribe }))
beforeEach(() => {
	vi.useFakeTimers(); post.mockClear()
	subscribe.mockReturnValue({ available: false, dispose: () => {} })
	get.mockReset().mockImplementation(async (url: string) => url.endsWith('/comments')
		? { data: { comments: [{ id: 1, fileId: 10, deletedAt: null }] } }
		: { data: { items: {} } })
})
afterEach(() => vi.useRealTimers())

describe('owner conversation recovery', () => {
	for (const [available, interval] of [[false, 30_000], [true, 300_000]] as const) {
		it(`recovers comments with native push ${available ? 'available' : 'unavailable'} without acknowledging arrivals`, async () => {
			subscribe.mockReturnValue({ available, dispose: () => {} })
			let review!: ReturnType<typeof useOwnerCommentReview>
			const image = { id: 10, folder: false, mimeType: 'image/jpeg' } as MediaItem
			const gallery = { id: 7, permissions: { role: 'owner' }, settings: { mode: 'collaboration', review: { comments: true } } } as Gallery
			const wrapper = mount(defineComponent({ setup() {
				review = useOwnerCommentReview(ref(gallery), ref([image]))
				return () => null
			} }))
			await review.openImage(image)
			const loads = () => get.mock.calls.filter(([url]) => url.endsWith('/comments'))
			expect(loads()).toHaveLength(1)
			await vi.advanceTimersByTimeAsync(interval - 1)
			expect(loads()).toHaveLength(1)
			await vi.advanceTimersByTimeAsync(1)
			await flushPromises()
			expect(loads()).toHaveLength(2)
			expect(post).toHaveBeenCalledOnce()
			review.close()
			await vi.advanceTimersByTimeAsync(interval)
			expect(loads()).toHaveLength(2)
			wrapper.unmount()
		})
	}
})
