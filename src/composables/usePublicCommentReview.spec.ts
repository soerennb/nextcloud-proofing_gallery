import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CollaborationState, MediaItem } from '../publicTypes.ts'
import { usePublicCommentReview } from './usePublicCommentReview.ts'

const { markCommentsRead, refreshBadges } = vi.hoisted(() => ({ markCommentsRead: vi.fn(async () => true), refreshBadges: vi.fn(async () => {}) }))
vi.mock('./useCommentBadges.ts', () => ({ useCommentBadges: () => ({ badges: ref({}), markCommentsRead, refreshBadges }) }))

function state(ids: number[], cursor: number): CollaborationState {
	return {
		policy: { enabled: true, visibility: 'collaborative', colorLabels: [], requiresSession: false },
		guest: null, likes: {}, colors: {}, colorStates: {}, selections: [], ratings: [], cursor,
		comments: ids.map(id => ({ id, fileId: 10, body: `Comment ${id}`, author: 'Reviewer', mine: false, createdAt: id, deletedAt: null, annotations: [] })),
	}
}

beforeEach(() => { markCommentsRead.mockClear(); refreshBadges.mockClear() })

describe('opening a public image', () => {
	it.each(['comment.created', 'comment.deleted', 'comment.resolved', 'comment.restored'])('refreshes counters for %s events', async type => {
		const current = ref<CollaborationState | null>(state([], 0))
		const wrapper = mount(defineComponent({ setup() {
			usePublicCommentReview({ items: ref([]), active: ref(null), state: current, nonce: ref('viewer'), enabled: () => true, load: async () => {}, request: vi.fn() })
			return () => null
		} }))
		current.value = { ...state([], 1), events: [{ id: 1, type: 'like.changed', payload: {}, createdAt: 1 }] }
		await flushPromises()
		expect(refreshBadges).not.toHaveBeenCalled()
		current.value = { ...state([2], 2), events: [{ id: 2, type, payload: { fileId: 10 }, createdAt: 2 }] }
		await flushPromises()
		expect(refreshBadges).toHaveBeenCalledOnce()
		wrapper.unmount()
	})

	it('keeps newer canonical comments and acknowledges only the opening snapshot', async () => {
		const current = ref<CollaborationState | null>(state([1, 2], 20))
		const load = vi.fn(async () => {})
		const wrapper = mount(defineComponent({ setup() {
			usePublicCommentReview({
				items: ref([]), active: ref({ id: 10 } as MediaItem), state: current, nonce: ref('viewer'), enabled: () => true, load,
				request: async () => new Response(JSON.stringify(state([1], 10))),
			})
			return () => null
		} }))
		await flushPromises()
		expect(load).toHaveBeenCalledOnce()
		expect(current.value?.comments.map(comment => comment.id)).toEqual([1, 2])
		expect(current.value?.cursor).toBe(20)
		expect(markCommentsRead).toHaveBeenCalledExactlyOnceWith(10, [1])
		wrapper.unmount()
	})

	it('does not acknowledge when comment loading fails', async () => {
		const wrapper = mount(defineComponent({ setup() {
			usePublicCommentReview({
				items: ref([]), active: ref({ id: 10 } as MediaItem), state: ref(null), nonce: ref('viewer'), enabled: () => true,
				load: async () => { throw new Error('unavailable') }, request: async () => new Response(JSON.stringify(state([1], 10))),
			})
			return () => null
		} }))
		await flushPromises()
		expect(markCommentsRead).not.toHaveBeenCalled()
		wrapper.unmount()
	})
})
