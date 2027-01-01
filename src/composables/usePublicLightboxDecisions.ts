import { computed } from 'vue'
import type { Ref } from 'vue'

import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { SelectionRules } from '../domain/selectionRules.ts'
import type { CollaborationState, MediaItem } from '../publicTypes.ts'

/** The guest's album selection as the lightbox sees it; absent when the gallery collects no selection. */
export interface PublicLightboxSelection { enabled: boolean; ids: number[]; rules: SelectionRules }

type GuestRating = Pick<CollaborationState['ratings'][number], 'rating' | 'pick'>

// The guest's choices for the open photo: what the gallery offers, the photo's state and the mutations behind them.
export function usePublicLightboxDecisions(options: {
	settings: () => GallerySettings
	collaboration: () => CollaborationState | null
	selection: () => PublicLightboxSelection | undefined
	item: Ref<MediaItem | null>
	rating: () => GuestRating
	mutate(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<boolean>
	compact: Ref<boolean>
	hidden: Ref<boolean>
	filmstrip: () => 'bottom' | 'side' | 'hidden'
}) {
	const offers = computed(() => {
		const settings = options.settings()
		const review = settings.mode === 'collaboration' ? settings.review : null
		const photo = !!options.item.value && !options.item.value.folder
		return {
			// One gesture per gallery: where clients choose an album selection, the heart would mean the same thing twice.
			canLike: photo && !!review && review.likes !== false && !options.selection()?.enabled,
			canSelect: photo && !!options.selection()?.enabled,
			canDecide: photo && !!review?.pick && !options.selection()?.enabled,
		}
	})
	const offered = computed(() => offers.value.canLike || offers.value.canSelect || offers.value.canDecide)
	const bindings = computed(() => {
		const selection = options.selection()
		const id = options.item.value?.id ?? 0
		return {
			...offers.value,
			itemId: id,
			liked: Boolean(options.collaboration()?.likes[id]?.mine),
			selected: !!selection?.ids.includes(id),
			selectedCount: selection?.ids.length ?? 0,
			rules: selection?.rules ?? { minimum: 0, maximum: 0 },
			decision: options.rating().pick,
			compact: options.compact.value,
			hidden: options.hidden.value,
			// Centre the bar under the photo: above a bottom filmstrip, beside a side one.
			style: { '--lightbox-decisions-bottom': options.filmstrip() === 'bottom' ? '104px' : '18px', insetInlineEnd: options.filmstrip() === 'side' ? '104px' : '0' },
		}
	})
	// Wide screens reserve room for the floating bar so PhotoSwipe fits the photo above it; phones measure the controls.
	const reservedHeight = computed(() => offered.value && !options.compact.value ? 72 : 0)

	async function send(path: string, method: 'POST' | 'PUT', body?: unknown) {
		const item = options.item.value
		if (item) await options.mutate(`media/${item.id}/${path}`, method, body)
	}
	const toggleLike = () => send('like', 'POST')
	const setGuestRating = (rating: number, pick = options.rating().pick) => send('rating', 'PUT', { rating, pick })

	return { bindings, offered, reservedHeight, toggleLike, setGuestRating }
}
