import { onBeforeUnmount, onMounted } from 'vue'

// Refreshes studio data quietly while the page is visible, and once more when the photographer comes
// back to the tab, so client results arrive without a manual refresh button.
export function useLiveRefresh(refresh: () => Promise<void> | void, intervalMs = 30_000): void {
	let timer: ReturnType<typeof setInterval> | undefined
	let running = false

	async function tick() {
		if (running || document.visibilityState !== 'visible') return
		running = true
		try { await refresh() } finally { running = false }
	}

	function onVisibility() {
		if (document.visibilityState === 'visible') void tick()
	}

	onMounted(() => {
		timer = setInterval(() => { void tick() }, intervalMs)
		document.addEventListener('visibilitychange', onVisibility)
	})

	onBeforeUnmount(() => {
		if (timer) clearInterval(timer)
		document.removeEventListener('visibilitychange', onVisibility)
	})
}
