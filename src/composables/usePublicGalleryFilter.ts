import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'

import type { CollaborationState, MediaItem } from '../publicTypes.ts'

export type PublicGalleryFilter = 'all' | 'selected' | 'liked'

// Lets a guest narrow the loaded photos to the ones they sent or liked. The selection in progress
// is not counted: it shows as ticks, and chips appearing mid-selection would shift the grid.
export function usePublicGalleryFilter(options: { collaboration: Ref<CollaborationState | null> }) {
	const filter = ref<PublicGalleryFilter>('all')
	const latestSelection = computed(() => {
		let latest: CollaborationState['selections'][number] | null = null
		for (const selection of options.collaboration.value?.selections ?? []) {
			if (selection.mine && (latest === null || selection.createdAt > latest.createdAt)) latest = selection
		}
		return latest
	})
	const chosenIds = computed(() => new Set(latestSelection.value?.fileIds ?? []))
	const likedIds = computed(() => new Set(Object.entries(options.collaboration.value?.likes ?? {}).filter(([, like]) => like.mine).map(([id]) => Number(id))))
	const counts = computed(() => ({ selected: chosenIds.value.size, liked: likedIds.value.size }))
	// A filter that no longer matches anything falls back to all photos.
	watch(counts, value => { if (filter.value !== 'all' && value[filter.value] === 0) filter.value = 'all' })

	function apply(items: MediaItem[]): MediaItem[] {
		if (filter.value === 'all') return items
		const ids = filter.value === 'selected' ? chosenIds.value : likedIds.value
		return items.filter(item => item.folder || ids.has(item.id))
	}

	return { filter, counts, apply, latestSelection }
}
