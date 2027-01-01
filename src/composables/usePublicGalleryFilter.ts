import { computed, ref, shallowRef, watch } from 'vue'
import type { Ref } from 'vue'

import type { CollaborationState, MediaItem } from '../publicTypes.ts'

export type PublicGalleryFilter = 'all' | 'selected' | 'liked'

// Lets a guest narrow the loaded photos to the ones they sent or liked. The selection in progress
// is not counted: it shows as ticks, and chips appearing mid-selection would shift the grid.
export function usePublicGalleryFilter(options: { collaboration: Ref<CollaborationState | null>; viewing?: Ref<boolean> }) {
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

	// The viewer keeps the photos it opened with: taking back a like there must not pull the photo away.
	const held = shallowRef<MediaItem[] | null>(null)
	watch(() => options.viewing?.value ?? false, viewing => { if (!viewing) held.value = null }, { flush: 'sync' })
	function applyInViewer(items: MediaItem[]): MediaItem[] {
		if (filter.value === 'all') return items
		if (options.viewing?.value && held.value) return held.value
		held.value = apply(items)
		return held.value
	}
	/** The visitor's own stars and Keep or Set aside, as marks on the grid. */
	const marks = computed(() => Object.fromEntries((options.collaboration.value?.ratings ?? []).filter(own => own.rating > 0 || own.pick !== 'none').map(own => [own.fileId, own])))

	return { filter, counts, apply, applyInViewer, marks, latestSelection }
}
