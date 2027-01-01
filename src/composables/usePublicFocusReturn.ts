import { watch } from 'vue'
import type { Ref } from 'vue'

// Focuses the native button inside an Ionic header button once it exists; the header is often rendered anew.
async function focusHeaderButton(selector: string, onlyIfLost = false) {
	for (let frame = 0; frame < 60; frame++) {
		await new Promise(resolve => requestAnimationFrame(resolve))
		if (onlyIfLost && document.activeElement && document.activeElement !== document.body) return
		const button = document.querySelector(selector)?.shadowRoot?.querySelector<HTMLElement>('button')
		if (button) { button.focus(); return }
	}
}

/**
 * Moves the focus to a part of the page once it exists, when the control that had it is gone.
 *
 * @param selector element to focus
 */
export async function focusRegion(selector: string) {
	for (let frame = 0; frame < 60; frame++) {
		await new Promise(resolve => requestAnimationFrame(resolve))
		const target = document.querySelector<HTMLElement>(selector)
		if (!target) continue
		if (!document.activeElement || document.activeElement === document.body) target.focus({ preventScroll: true })
		return
	}
}

// Returns the focus to the header after the search or a sheet closes.
export function usePublicFocusReturn(searchOpen: Ref<boolean>, activePanel: Ref<string | null>) {
	// Closing the search returns the focus to its button.
	watch(searchOpen, (open, wasOpen) => {
		if (!open && wasOpen) void focusHeaderButton('.gallery-app-header__search-toggle')
	})
	// A sheet opened from the options menu has no trigger left once it closes (the menu item is gone),
	// so the focus goes back to the menu button instead of the start of the page.
	watch(activePanel, (panel, previous) => {
		if (panel === null && previous !== null && previous !== 'menu') void focusHeaderButton('.gallery-app-header__more', true)
	})
}
