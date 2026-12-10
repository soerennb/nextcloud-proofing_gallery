import { onBeforeUnmount, ref, watch } from 'vue'

/**
 * Nextcloud's stock primary colours. An instance that still uses one of them
 * has no branding of its own, so the studio may use its petrol accent; any
 * other colour is the instance's or the user's choice and wins.
 */
const stockPrimaryColors = new Set(['#00679e', '#0082c9'])

export type StudioAppearance = 'light' | 'dark' | 'native'
export type StudioAccent = 'studio' | 'instance'

function enabledThemes(): string[] {
	return (document.body.dataset.themes ?? '').split(',').map(theme => theme.trim()).filter(Boolean)
}

function resolveAppearance(systemDark: boolean): StudioAppearance {
	const themes = enabledThemes()
	// High-contrast and dyslexia-friendly themes carry their own tested palette; never paint over them.
	if (themes.some(theme => theme.includes('highcontrast'))) return 'native'
	if (themes.some(theme => theme.startsWith('dark'))) return 'dark'
	if (themes.includes('light')) return 'light'
	return systemDark ? 'dark' : 'light'
}

function resolveAccent(): StudioAccent {
	const theming = (window as Window & { OCA?: { Theming?: { primaryColor?: string } } }).OCA?.Theming
	const primary = (theming?.primaryColor
		?? getComputedStyle(document.body).getPropertyValue('--color-primary').trim()).toLowerCase()
	return primary === '' || stockPrimaryColors.has(primary) ? 'studio' : 'instance'
}

/**
 * The studio follows the appearance the user chose in Nextcloud and the
 * instance's primary colour instead of keeping its own switch. Admin and
 * Personal settings pass their own root so they share the studio look.
 *
 * @param rootId Element id that receives the studio theme attributes.
 */
export function useStudioTheme(rootId = 'proofing_gallery') {
	const systemTheme = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null
	const appearance = ref<StudioAppearance>(resolveAppearance(systemTheme?.matches ?? false))
	const accent = resolveAccent()
	const apply = () => {
		const root = document.getElementById(rootId)
		if (root) {
			root.dataset.studioTheme = appearance.value
			root.dataset.studioAccent = accent
		}
		document.body.dataset.proofingGalleryTheme = appearance.value
		document.body.dataset.proofingGalleryAccent = accent
	}
	const onSystemTheme = (event: MediaQueryListEvent) => { appearance.value = resolveAppearance(event.matches) }

	watch(appearance, apply, { immediate: true })
	systemTheme?.addEventListener('change', onSystemTheme)
	onBeforeUnmount(() => {
		systemTheme?.removeEventListener('change', onSystemTheme)
		delete document.body.dataset.proofingGalleryTheme
		delete document.body.dataset.proofingGalleryAccent
	})

	return { appearance, accent }
}
