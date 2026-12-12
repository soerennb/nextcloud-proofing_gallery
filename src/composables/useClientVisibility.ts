import { showError } from '@nextcloud/dialogs'
import { ref } from 'vue'

import { t } from '../l10n.ts'
import { fetchMediaCulling, updateMediaCulling } from '../services/galleryApi.ts'
import type { MediaCull } from '../types.ts'
import { defaultCullState } from '../domain/cullingWorkspace.ts'

/**
 * Hiding a photo from clients is the culling reject: the gallery hides rejected photos from client links.
 * The state is loaded when a photo's menu opens, so the grid never asks for every photo at once.
 *
 * @param galleryId reads the current gallery id
 */
export function useClientVisibility(galleryId: () => number) {
	const states = ref<Record<number, MediaCull | 'loading'>>({})

	async function load(fileId: number) {
		if (states.value[fileId]) return
		states.value[fileId] = 'loading'
		try {
			const [state] = await fetchMediaCulling(galleryId(), [fileId])
			// A photo nobody has culled yet has no row: it starts from the neutral state.
			states.value[fileId] = state ?? defaultCullState(fileId)
		} catch {
			delete states.value[fileId]
		}
	}

	function hidden(fileId: number): boolean | null {
		const state = states.value[fileId]
		return state && state !== 'loading' ? state.pick === 'reject' : null
	}

	async function toggle(fileId: number) {
		const state = states.value[fileId]
		if (!state || state === 'loading') return
		try {
			const [saved] = await updateMediaCulling(galleryId(), [{ ...state, pick: state.pick === 'reject' ? 'none' : 'reject', expectedRevision: state.revision }])
			if (saved) states.value[fileId] = saved
		} catch {
			delete states.value[fileId]
			showError(t('proofing_gallery', 'The photo could not be updated. Try again.'))
		}
	}

	return { load, hidden, toggle }
}
