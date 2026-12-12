import type { Ref } from 'vue'
import { onBeforeUnmount, ref, watch } from 'vue'

/**
 * "Saved" is news only right after a save; a label that never leaves stops being read.
 *
 * @param saving Whether a save is running.
 * @param failed Whether the last save failed.
 * @param visibleFor How long the confirmation stays, in milliseconds.
 */
export function useRecentlySaved(saving: Ref<boolean>, failed: Ref<boolean>, visibleFor = 2500) {
	const recentlySaved = ref(false)
	let timer: ReturnType<typeof setTimeout> | undefined
	watch(saving, (value, previous) => {
		clearTimeout(timer)
		recentlySaved.value = false
		if (!previous || value || failed.value) return
		recentlySaved.value = true
		timer = setTimeout(() => { recentlySaved.value = false }, visibleFor)
	})
	onBeforeUnmount(() => clearTimeout(timer))
	return recentlySaved
}
