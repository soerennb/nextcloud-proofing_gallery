import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Lets a details element behave like a popover: Escape closes it and returns
 * focus to its summary, a click elsewhere closes it.
 */
export function useDismissibleDetails() {
	const details = ref<HTMLDetailsElement | null>(null)

	/**
	 * @param event Keyboard or pointer event that may dismiss the details element
	 */
	function dismiss(event: KeyboardEvent | PointerEvent) {
		const element = details.value
		if (!element?.open) return
		if (event instanceof KeyboardEvent) {
			if (event.key !== 'Escape') return
			element.open = false
			element.querySelector('summary')?.focus()
			return
		}
		if (!element.contains(event.target as Node)) element.open = false
	}

	onMounted(() => {
		document.addEventListener('keydown', dismiss)
		document.addEventListener('pointerdown', dismiss)
	})
	onBeforeUnmount(() => {
		document.removeEventListener('keydown', dismiss)
		document.removeEventListener('pointerdown', dismiss)
	})

	return details
}
