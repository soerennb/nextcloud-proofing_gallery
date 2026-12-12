import { flushPromises } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

import { defaultCullState } from '../domain/cullingWorkspace.ts'
import type { IndexedMediaItem, MediaCull } from '../types.ts'

const fetchIndexedMedia = vi.fn()
vi.mock('../services/galleryApi.ts', () => ({ fetchIndexedMedia: (...args: unknown[]) => fetchIndexedMedia(...args) }))

const { useCullProgress } = await import('./useCullProgress.ts')

function setup(filtered: boolean, loaded: number, total: number) {
	const items = ref(Array.from({ length: loaded }, (_, index) => ({ id: index + 1 }) as IndexedMediaItem))
	const states: Record<number, MediaCull> = { 1: { ...defaultCullState(1), rating: 3 }, 2: { ...defaultCullState(2), pick: 'reject' } }
	return useCullProgress({ galleryId: () => 7, items, total: ref(total), filtered: ref(filtered), saving: ref(false), stateFor: id => states[id] ?? defaultCullState(id) })
}

describe('useCullProgress', () => {
	it('counts the loaded photos live when the whole gallery is loaded and unfiltered', () => {
		fetchIndexedMedia.mockReset()
		expect(setup(false, 4, 4).value).toEqual({ reviewed: 2, count: 4, percent: 50 })
		expect(fetchIndexedMedia).not.toHaveBeenCalled()
	})

	it('asks the server for the whole gallery while a filter narrows the view', async () => {
		fetchIndexedMedia.mockReset()
		fetchIndexedMedia.mockImplementation((_id, _limit, _cursor, _path, _signal, _sort, _direction, filters) => Promise.resolve({ total: filters?.ownerPick === 'none' ? 6 : 8 }))
		const progress = setup(true, 2, 2)
		await flushPromises()
		expect(progress.value).toEqual({ reviewed: 2, count: 8, percent: 25 })
	})
})
