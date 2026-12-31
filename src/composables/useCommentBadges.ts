import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { CommentBadges } from '../domain/commentBadges.ts'
import { serialTask } from '../domain/serialTask.ts'

/** Window changes while scrolling settle before missing badges are requested. */
export const BADGE_WINDOW_DELAY_MS = 250
const BATCH = 200

export function useCommentBadges(options: {
	items: Ref<Array<{ id: number }>>
	enabled(): boolean
	identity(): string
	fetch(ids: number[]): Promise<CommentBadges>
	acknowledge(fileId: number, commentIds: number[]): Promise<boolean>
}) {
	const failed = ref(new Set<number>())
	const badgeError = computed(() => currentIds().some(id => failed.value.has(id)))
	const badges = ref<CommentBadges>({})
	let disposed = false, epoch = 0
	let identityKey = ''
	let windowTimer: ReturnType<typeof setTimeout> | null = null
	const currentIds = () => [...new Set(options.items.value.map(item => item.id))]
	const active = (current: number) => !disposed && current === epoch && options.enabled()

	async function fetchInBatches(ids: number[], current: number, merge: (next: CommentBadges) => void): Promise<boolean> {
		for (let start = 0; start < ids.length; start += BATCH) {
			// Items that left the view since the request started are not worth a request.
			const visible = new Set(currentIds())
			const chunk = ids.slice(start, start + BATCH).filter(id => visible.has(id))
			if (!active(current)) return false
			if (!chunk.length) continue
			try {
				const result = await options.fetch(chunk)
				if (!active(current)) return false
				for (const id of chunk) failed.value.delete(id)
				merge(result)
			} catch {
				if (active(current)) for (const id of chunk) failed.value.add(id)
				return false
			}
		}
		return active(current)
	}

	/** Authoritative refresh of every current item, after comment or read events. */
	async function refresh() {
		if (disposed || !options.enabled() || document.hidden) return
		const current = epoch
		const next: CommentBadges = {}
		if (!await fetchInBatches(currentIds(), current, result => Object.assign(next, result))) return
		// Badges outside the current window are dropped instead of left stale; they reload when shown again.
		const ids = new Set(currentIds().map(String))
		badges.value = { ...Object.fromEntries(Object.entries(badges.value).filter(([id]) => ids.has(id))), ...next }
	}

	/** Loads only items without a known badge, so scrolling costs one request per settled window. */
	async function loadMissing() {
		if (disposed || !options.enabled() || document.hidden) return
		const current = epoch
		const missing = currentIds().filter(id => !(id in badges.value))
		if (!missing.length) return
		await fetchInBatches(missing, current, result => {
			if (active(current)) badges.value = { ...badges.value, ...result }
		})
	}

	const refreshBadges = serialTask(refresh)
	const loadMissingBadges = serialTask(loadMissing)
	function cancelWindowTimer() {
		if (windowTimer !== null) clearTimeout(windowTimer)
		windowTimer = null
	}

	async function markCommentsRead(fileId: number, commentIds: number[]): Promise<boolean> {
		const current = epoch
		try {
			for (let start = 0; start < commentIds.length; start += BATCH) {
				if (!active(current)) return false
				if (!await options.acknowledge(fileId, commentIds.slice(start, start + BATCH))) return false
			}
			if (!active(current)) return false
			await refreshBadges()
			return true
		} catch { return false }
	}

	watch(() => JSON.stringify([options.enabled(), options.identity()]), nextIdentity => {
		// A different viewer or disabled comments invalidate every known badge.
		epoch++
		cancelWindowTimer()
		badges.value = {}
		failed.value.clear()
		identityKey = nextIdentity
		void loadMissingBadges()
	}, { immediate: true })
	watch(() => options.items.value.map(item => item.id).join(','), () => {
		if (identityKey === '' || !options.enabled()) return
		cancelWindowTimer()
		windowTimer = setTimeout(() => { windowTimer = null; void loadMissingBadges() }, BADGE_WINDOW_DELAY_MS)
	})
	onMounted(() => { document.addEventListener('visibilitychange', refreshBadges) })
	onBeforeUnmount(() => { disposed = true; epoch++; cancelWindowTimer(); document.removeEventListener('visibilitychange', refreshBadges) })
	return { badgeError, badges, refreshBadges, markCommentsRead }
}
