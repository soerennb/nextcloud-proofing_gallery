import { ref } from 'vue'

import type { MediaItem } from '../publicTypes.ts'

// Natural image sizes learned from loaded tiles, so layouts and the lightbox use real aspect ratios.
export function usePublicMediaDimensions() {
	const dimensions = ref<Record<number, { width: number; height: number }>>({})

	function itemRatio(item: MediaItem): number {
		const known = dimensions.value[item.id]
		const width = known?.width ?? item.width ?? item.metadata?.width ?? 0
		const height = known?.height ?? item.height ?? item.metadata?.height ?? 0
		if (width > 0 && height > 0) return width / height
		return item.mimeType.startsWith('video/') ? 16 / 9 : 4 / 3
	}

	function rememberDimensions(item: MediaItem, event: Event) {
		const image = event.currentTarget as HTMLImageElement
		if (!image.naturalWidth || !image.naturalHeight) return
		const previous = dimensions.value[item.id]
		if (previous?.width === image.naturalWidth && previous.height === image.naturalHeight) return
		dimensions.value = { ...dimensions.value, [item.id]: { width: image.naturalWidth, height: image.naturalHeight } }
	}

	return { dimensions, itemRatio, rememberDimensions }
}
