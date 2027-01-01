import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { usePublicGalleryControls } from './usePublicGalleryControls.ts'
import type { GallerySettings } from '../domain/gallerySettings.ts'

function controls(delivered: boolean, downloadScope: GallerySettings['delivery']['downloadScope'] = 'none') {
	const settings = ref({ mode: 'collaboration', review: { selections: true }, delivery: { downloadScope }, presentation: { story: { sections: [] } } } as unknown as GallerySettings)
	return usePublicGalleryControls({
		total: ref(3),
		currentPage: ref(1),
		visiblePageCount: ref(1),
		mobileViewport: ref(false),
		activePanel: ref(null),
		scope: ref(null),
		sortOverride: ref(false),
		settings,
		galleryEmpty: ref(false),
		downloadScope: ref(downloadScope),
		selectedIds: ref([]),
		savingSelection: ref(false),
		effectiveTheme: ref('light'),
		eventAlbumRoot: ref(false),
		delivered: ref(delivered),
		review: ref({ enabled: false }),
		collaborationError: ref(''),
	} as unknown as Parameters<typeof usePublicGalleryControls>[0]).value
}

describe('public gallery controls', () => {
	it('stops offering a selection once the gallery is complete, unless choosing serves downloads', () => {
		expect(controls(false)).toMatchObject({ canSelect: true, canSaveSelection: true })
		expect(controls(true)).toMatchObject({ canSelect: false, canSaveSelection: false })
		expect(controls(true, 'selection')).toMatchObject({ canSelect: true, canSaveSelection: false })
	})
})
