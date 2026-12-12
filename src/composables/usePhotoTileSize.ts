import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

export type PhotoTileSize = 0 | 1 | 2

const storageKey = 'proofing_gallery.photoTileSize'
// Smallest tile width per step; phones get two or three columns, wide screens up to about seven.
const desktopWidths = [140, 200, 300] as const
const phoneWidths = [100, 150, 300] as const

/** The Photos tab's thumbnail size: three steps the photographer picks once and keeps across galleries. */
export function usePhotoTileSize() {
	const stored = globalThis.localStorage?.getItem(storageKey)
	const size = ref<PhotoTileSize>(stored === '0' ? 0 : stored === '2' ? 2 : 1)
	const viewport = ref(globalThis.innerWidth ?? 1280)
	const update = () => { viewport.value = globalThis.innerWidth }
	onMounted(() => globalThis.addEventListener('resize', update))
	onBeforeUnmount(() => globalThis.removeEventListener('resize', update))
	watch(size, value => {
		try { globalThis.localStorage?.setItem(storageKey, String(value)) } catch { /* private mode keeps the choice for this visit */ }
	})
	const minItemWidth = computed(() => (viewport.value <= 600 ? phoneWidths : desktopWidths)[size.value])
	return { size, minItemWidth }
}
