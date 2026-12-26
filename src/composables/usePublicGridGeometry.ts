import { computed } from 'vue'
import type { Ref } from 'vue'
import { calculateMediaLayout } from '../domain/mediaGridLayout.ts'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { MediaItem } from '../publicTypes.ts'

export function usePublicGridGeometry(options: {
	settings: Ref<GallerySettings>
	mobile: Ref<boolean>
	width: Ref<number>
	items: Ref<MediaItem[]>
	layout: Ref<'grid' | 'masonry' | 'list' | 'story'>
	resolved: Ref<boolean>
	ratio(item: MediaItem): number
}) {
	const tileGap = computed(() => (options.mobile.value ? { wide: 6, tight: 1, normal: 2 } : { wide: 12, tight: 2, normal: 5 })[options.settings.value.presentation.tileGap])
	// A handful of photos on a wide screen should read as a portfolio, not as thumbnails beside empty space.
	const smallSetScale = computed(() => {
		if (options.mobile.value) return 1
		const count = options.items.value.length
		return count <= 6 ? 1.6 : count <= 12 ? 1.3 : 1
	})
	const tileMinWidth = computed(() => Math.round((options.mobile.value ? { large: 180, small: 110, medium: 150 } : { large: 300, small: 150, medium: 190 })[options.settings.value.presentation.tileSize] * smallSetScale.value))
	const targetRowHeight = computed(() => Math.min(440, Math.round((options.mobile.value ? { large: 210, small: 132, medium: 168 } : { large: 300, small: 170, medium: 230 })[options.settings.value.presentation.tileSize] * smallSetScale.value)))
	const gridPlaceholderStyle = computed(() => {
		if (options.resolved.value) return undefined
		const padding = Math.max(8, Math.min(options.width.value * 0.02, 28)) * 2
		const grid = calculateMediaLayout({
			containerWidth: Math.max(1, options.width.value - padding),
			aspectRatios: options.items.value.map(options.ratio),
			mode: options.layout.value === 'story' ? 'grid' : options.layout.value,
			minItemWidth: tileMinWidth.value,
			gap: tileGap.value,
			targetRowHeight: targetRowHeight.value,
			listRowHeight: options.mobile.value ? 132 : 172,
			singleColumn: false,
		})
		return { minHeight: `${grid.totalHeight}px` }
	})
	return { tileGap, tileMinWidth, targetRowHeight, gridPlaceholderStyle }
}
