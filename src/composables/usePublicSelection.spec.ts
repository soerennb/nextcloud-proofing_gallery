import { flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { MediaItem } from '../publicTypes.ts'
import { usePublicSelection } from './usePublicSelection.ts'

const token = 'tok123'
const key = `proofing-gallery-selection:${token}`

function setup(mode = 'collaboration', mutate = vi.fn(async () => true), downloadScope = 'all', review?: Parameters<typeof usePublicSelection>[0]['review']) {
	return usePublicSelection({
		token,
		preview: false,
		settings: ref({ mode, delivery: { downloadScope } } as unknown as GallerySettings),
		mediaItems: ref([] as MediaItem[]),
		closePanel: vi.fn(),
		mutate,
		review,
	})
}
const item = (id: number) => ({ id }) as MediaItem

describe('usePublicSelection', () => {
	beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

	it('resumes downloads in this tab and reviews a shared draft neutrally elsewhere', async () => {
		const first = setup()
		first.startSelectionMode(true)
		first.toggleSelection(item(4))
		first.toggleSelection(item(9))
		await flushPromises()
		const resumed = setup()
		expect(resumed.selectionMode.value).toBe(true)
		expect(resumed.downloadIntent.value).toBe(true)
		expect(setup('collaboration', undefined, 'none').selectionMode.value).toBe(false)
		sessionStorage.clear()
		const fresh = setup()
		expect(fresh.selectedIds.value).toEqual([4, 9])
		expect(fresh.selectionMode.value).toBe(false)
	})

	it('changes the primary action without copying or sending the list', () => {
		const mutate = vi.fn(async () => true)
		const selection = setup('collaboration', mutate)
		selection.startSelectionMode()
		selection.toggleSelection(item(7))
		selection.finishSelectionMode()
		selection.startSelectionMode(true)
		expect(selection.downloadIntent.value).toBe(true)
		expect(selection.selectedIds.value).toEqual([7])
		selection.toggleSelection(item(8))
		selection.finishSelectionMode()
		selection.startSelectionMode()
		expect(selection.downloadIntent.value).toBe(false)
		expect(selection.selectedIds.value).toEqual([7, 8])
		expect(mutate).not.toHaveBeenCalled()
	})

	it('keeps an unsent selection across a reload', async () => {
		const first = setup()
		first.startSelectionMode()
		first.toggleSelection(item(4))
		first.toggleSelection(item(9))
		await flushPromises()
		expect(JSON.parse(localStorage.getItem(key) ?? '[]')).toEqual([4, 9])

		const reloaded = setup()
		expect(reloaded.selectedIds.value).toEqual([4, 9])
		expect(reloaded.selectionMode.value).toBe(true)
	})

	it('keeps the chosen photos when the client is done selecting', async () => {
		const selection = setup()
		selection.startSelectionMode()
		selection.toggleSelection(item(4))
		selection.finishSelectionMode()
		await flushPromises()
		expect(selection.selectionMode.value).toBe(false)
		expect(selection.selectedIds.value).toEqual([4])
		expect(JSON.parse(localStorage.getItem(key) ?? '[]')).toEqual([4])
		expect(selection.discardedIds.value).toEqual([])
	})

	it('keeps the preferred photo and drops the ones it was compared with', () => {
		const selection = setup()
		for (const id of [4, 9, 12, 20]) selection.toggleSelection(item(id))
		selection.openSelectionCompare()
		expect(selection.compareOpen.value).toBe(true)
		selection.keepCompared(9, [4, 9, 12, 20])
		expect(selection.compareOpen.value).toBe(false)
		expect(selection.selectedIds.value).toEqual([9])
	})

	it('never drops a photo the comparison did not show', () => {
		const selection = setup()
		for (const id of [4, 9, 12]) selection.toggleSelection(item(id))
		selection.openSelectionCompare()
		selection.keepCompared(4, [4, 9])
		expect(selection.selectedIds.value).toEqual([4, 12])
		expect(selection.compareOpen.value).toBe(true)
		expect(selection.compareItems.value.map(value => value.id)).toEqual([4, 12])
		selection.removeCompared(12)
		expect(selection.selectedIds.value).toEqual([4])
		expect(selection.compareOpen.value).toBe(false)
	})

})

describe('usePublicSelection in a review round', () => {
	beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

	it('continues a returned selection and sends exactly the photos shown', async () => {
		const mutate = vi.fn(async () => true)
		const submit = vi.fn(async () => true)
		const selection = setup('collaboration', mutate, 'all', { openDraft: () => ({ fileIds: [1, 2, 3], message: 'Cover first' }), submit, refresh: vi.fn(async () => {}) })
		selection.startSelectionMode()
		expect(selection.selectedIds.value).toEqual([1, 2, 3])
		expect(selection.selectionMessage.value).toBe('Cover first')
		selection.toggleSelection(item(6))
		await selection.saveSelection('Mia')
		expect(mutate).toHaveBeenCalledWith('selections', 'POST', { name: 'Mia', message: 'Cover first', fileIds: [1, 2, 3, 6] })
		expect(submit).toHaveBeenCalledOnce()
		expect(selection.sentMoment.value).toEqual({ count: 4, coverId: 1 })
		expect(selection.selectedIds.value).toEqual([])
	})

	it('keeps the ticks when the round refuses the selection, and never thanks for a draft', async () => {
		const refresh = vi.fn(async () => {})
		const refused = setup('collaboration', vi.fn(async () => true), 'all', { openDraft: () => null, submit: async () => false, refresh })
		refused.toggleSelection(item(5))
		await refused.saveSelection('Ben')
		expect(refused.selectedIds.value).toEqual([5])
		expect(refused.sentMoment.value).toBeNull()
		await refused.saveSelection('Ben', false)
		expect(refused.sentMoment.value).toBeNull()
		expect(refused.selectedIds.value).toEqual([])
		expect(refresh).toHaveBeenCalled()
	})

})

describe('usePublicSelection drafts', () => {
	beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

	it('offers to undo a cleared selection', async () => {
		const selection = setup()
		selection.startSelectionMode()
		selection.toggleSelection(item(4))
		selection.discardSelection()
		await flushPromises()
		expect(selection.selectedIds.value).toEqual([])
		expect(selection.discardedIds.value).toEqual([4])
		expect(localStorage.getItem(key)).toBeNull()

		selection.undoDiscardSelection()
		expect(selection.selectedIds.value).toEqual([4])
		expect(selection.selectionMode.value).toBe(true)
		expect(selection.discardedIds.value).toEqual([])
		// The fading toast still names the discarded count, not zero.
		expect(selection.discardedCount.value).toBe(1)
	})

	it('forgets the draft once the selection is sent', async () => {
		const selection = setup()
		selection.startSelectionMode()
		selection.toggleSelection(item(4))
		await selection.saveSelection('Ours')
		await flushPromises()
		expect(localStorage.getItem(key)).toBeNull()
		expect(selection.discardedIds.value).toEqual([])
	})

	it('ignores tampered drafts and galleries without collaboration', () => {
		localStorage.setItem(key, JSON.stringify([3, 'x', -1, 3, 1.5]))
		expect(setup().selectedIds.value).toEqual([3])
		expect(setup('presentation').selectedIds.value).toEqual([])
	})
})
