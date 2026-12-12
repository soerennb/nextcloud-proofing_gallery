import { computed, ref } from 'vue'
import type { Ref } from 'vue'

import type { GallerySettings } from '../domain/gallerySettings.ts'

// The opening image of a gallery (the server resolves "use preview image" to the automatic preview image).
// A cinematic cover fills the first screen with the title on the photograph and the header floating above it.
export function usePublicHero(options: {
	settings: Ref<GallerySettings>
	chosenHeroUrl: Ref<string | null>
	/** A running photo booth opens on its newest photos; a cover would push them below the fold. */
	live?: () => boolean
}) {
	const heroUrl = computed(() => {
		const presentation = options.settings.value.presentation
		if (presentation.openerStyle === 'minimal' || options.live?.()) return null
		return options.chosenHeroUrl.value
	})
	const heroFocus = computed(() => ({ x: options.settings.value.presentation.heroFocusX, y: options.settings.value.presentation.heroFocusY }))
	const overlay = computed(() => {
		const presentation = options.settings.value.presentation
		return presentation.openerStyle === 'cinematic' && presentation.titleMode === 'large' && heroUrl.value !== null
	})
	const scrolledPastHero = ref(false)
	function trackScroll(scrollTop: number) {
		scrolledPastHero.value = scrollTop > window.innerHeight * 0.55
	}
	const headerOverHero = computed(() => overlay.value && !scrolledPastHero.value)
	// Search and selection toolbars always stay solid.
	function headerBindings(toolbarBusy: boolean) {
		return {
			class: [`logo-${options.settings.value.presentation.logoBackground}`, { 'gallery-app-header--over-hero': headerOverHero.value && !toolbarBusy }],
			condensedTitle: overlay.value && scrolledPastHero.value,
		}
	}
	const openerBindings = computed(() => ({ heroUrl: heroUrl.value, heroFocus: heroFocus.value, overlay: overlay.value }))
	return { heroUrl, heroFocus, overlay, headerOverHero, scrolledPastHero, trackScroll, headerBindings, openerBindings }
}
