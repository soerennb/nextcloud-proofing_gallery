import type { Ref } from 'vue'
import { computed, ref, watch } from 'vue'

import { fetchIndexedMedia } from '../services/galleryApi.ts'
import type { IndexedMediaItem, MediaCull } from '../types.ts'

/**
 * Whether a photo carries any culling decision.
 *
 * @param state The photo's culling state.
 */
export function isReviewed(state: MediaCull): boolean {
	return state.rating > 0 || state.pick !== 'none' || state.color !== 'none'
}

/**
 * Culling progress always means the whole gallery. Without a filter and with every photo loaded it is
 * counted live from the loaded states; otherwise the server counts all photos and the undecided ones.
 *
 * @param options What the progress is counted from.
 * @param options.galleryId Reads the gallery id.
 * @param options.items The loaded photos.
 * @param options.total How many photos the current view holds.
 * @param options.filtered Whether a filter narrows the view.
 * @param options.saving Whether a culling change is being saved.
 * @param options.indexState Current indexing phase.
 * @param options.stateFor Reads one photo's culling state.
 */
export function useCullProgress(options: {
	galleryId: () => number
	items: Ref<IndexedMediaItem[]>
	total: Ref<number>
	filtered: Ref<boolean>
	saving: Ref<boolean>
	indexState?: Ref<string | undefined>
	stateFor: (fileId: number) => MediaCull
}) {
	const server = ref<{ total: number, undecided: number } | null>(null)
	const local = computed(() => !options.filtered.value && options.items.value.length >= options.total.value)
	let request = 0

	async function refresh() {
		if (local.value) return
		const current = ++request
		try {
			const [all, undecided] = await Promise.all([
				fetchIndexedMedia(options.galleryId(), 1),
				fetchIndexedMedia(options.galleryId(), 1, null, '', undefined, 'name', 'asc', { ownerRating: 0, ownerPick: 'none', ownerColor: 'none' }),
			])
			if (current === request) server.value = { total: all.total, undecided: undecided.total }
		} catch {
			// The header keeps its last known numbers.
		}
	}

	watch(local, value => { if (!value) void refresh() }, { immediate: true })
	if (options.indexState) watch(options.indexState, (_, old) => { if (old === 'running') void refresh() })
	watch(options.filtered, () => { void refresh() })
	watch(options.saving, (value, previous) => { if (previous && !value) void refresh() })

	return computed(() => {
		const count = local.value ? options.items.value.length : server.value?.total ?? options.total.value
		const reviewed = local.value
			? options.items.value.filter(item => isReviewed(options.stateFor(item.id))).length
			: server.value ? server.value.total - server.value.undecided : 0
		return { reviewed, count, percent: count ? Math.round(reviewed / count * 100) : 0 }
	})
}
