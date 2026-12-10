import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'

const dialogs = vi.hoisted(() => ({ showSuccess: vi.fn(), showUndo: vi.fn() }))
const api = vi.hoisted(() => ({ updateGallery: vi.fn() }))

vi.mock('@nextcloud/dialogs', () => dialogs)
vi.mock('../services/galleryApi.ts', () => api)
// Browsers clone Vue proxies; the test runtime does not, so plain JSON stands in.
vi.stubGlobal('structuredClone', <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T)

import { createDefaultGallerySettings } from '../domain/gallerySettings.ts'
import type { Gallery } from '../types.ts'
import { useGalleryDraft } from './useGalleryDraft.ts'

function gallery(title: string, revision: number): Gallery {
	return { id: 3, title, revision, settings: createDefaultGallerySettings(), permissions: { role: 'owner', canEdit: true, canManageAccess: true, canArchive: true } } as unknown as Gallery
}

function mountDraft() {
	let current = gallery('Before', 1)
	let exposed!: ReturnType<typeof useGalleryDraft>
	mount(defineComponent({
		setup() {
			exposed = useGalleryDraft({ gallery: () => current, updated: next => { current = next }, saved: () => {} })
			return () => null
		},
	}))
	exposed.resetDraft()
	return exposed
}

describe('useGalleryDraft', () => {
	it('offers one undo after autosave that restores the draft from before the burst', async () => {
		dialogs.showUndo.mockReturnValue({ hideToast: vi.fn() })
		api.updateGallery.mockImplementation(async (_id: number, input: { title: string }) => gallery(input.title, 2))
		const draft = mountDraft()

		draft.draft.title = 'During'
		await draft.flushSave()
		draft.draft.title = 'After'
		await draft.flushSave()

		expect(dialogs.showUndo).toHaveBeenCalledTimes(2)
		const undo = dialogs.showUndo.mock.calls.at(-1)![1] as () => void
		undo()
		expect(draft.draft.title).toBe('Before')

		await draft.flushSave()
		await flushPromises()
		expect(api.updateGallery).toHaveBeenLastCalledWith(3, expect.objectContaining({ title: 'Before' }))
		expect(dialogs.showUndo).toHaveBeenCalledTimes(2)
	})
})
