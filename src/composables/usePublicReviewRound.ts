import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { publicFeedbackError } from '../domain/feedbackPermissions.ts'
import { reviewIsOpen } from '../domain/publicGalleryStatus.ts'
import type { PublicReviewState } from '../publicTypes.ts'

const REFRESH_MS = 24_000

/**
 * The server no longer serves this page: the link was withdrawn or replaced, or its password session ended.
 *
 * @param response answer of a public endpoint
 */
export function accessEnded(response: Pick<Response, 'status' | 'redirected'>): boolean {
	return response.redirected || response.status === 401 || response.status === 404
}

// The review round of this link, kept current while the page stays open: the photographer may ask
// for changes, approve or complete the gallery, and another guest may send a selection meanwhile.
export function usePublicReviewRound(options: {
	initial?: PublicReviewState
	enabled: boolean
	nonce: Ref<string>
	error: Ref<string>
	failed: Ref<unknown>
	endpoint(path: string): string
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
}) {
	const review = ref<PublicReviewState>(options.initial ?? { enabled: false, dueDate: null, rules: { minimum: 0, maximum: 0 }, progress: null, current: null })
	const linkEnded = ref(false)
	let disposed = false
	let timer: ReturnType<typeof setInterval> | undefined
	let generation = 0

	async function refresh(): Promise<void> {
		if (!options.enabled || disposed) return
		const request = ++generation
		try {
			const response = await fetch(options.endpoint('review'), { credentials: 'same-origin', headers: { Accept: 'application/json' } })
			if (disposed || request !== generation) return
			if (accessEnded(response)) { linkEnded.value = true; return }
			if (!response.ok) return
			const state = await response.json() as PublicReviewState
			if (!disposed && request === generation) { review.value = state; linkEnded.value = false }
		} catch { /* The next refresh tries again; an offline page keeps its last known state. */ }
	}

	/** The visitor's own draft or returned selection that can still be changed. */
	function openDraft(): { fileIds: number[]; message: string } | null {
		const { enabled, current, progress } = review.value
		if (!enabled || !reviewIsOpen(current) || progress?.status !== 'open' || !progress.fileIds?.length) return null
		return { fileIds: progress.fileIds, message: progress.message ?? '' }
	}

	/** Sends the selection that was just saved. */
	async function submit(): Promise<boolean> {
		try {
			const response = await options.request('review/submit', { method: 'POST' })
			const payload = await response.json().catch(() => ({})) as PublicReviewState & { code?: string; limit?: number }
			if (response.ok && payload.current) {
				generation++
				review.value = payload
				return true
			}
			options.error.value = publicFeedbackError(response.status, payload.code, payload.limit)
			void refresh()
		} catch {
			options.error.value = publicFeedbackError(0)
		}
		return false
	}

	function visibilityChanged() {
		clearInterval(timer)
		if (document.hidden) return
		void refresh()
		if (review.value.enabled) timer = setInterval(() => void refresh(), REFRESH_MS)
	}
	// A failed refresh or page may mean that the link itself is gone; the round's own endpoint tells.
	watch(options.failed, failed => { if (failed) void refresh() })
	watch(options.nonce, nonce => { if (nonce) void refresh() })
	onMounted(() => {
		if (!options.enabled) return
		document.addEventListener('visibilitychange', visibilityChanged)
		// The page arrives without knowing its visitor; only this answer says whose selection was sent.
		if (review.value.enabled) void refresh()
		if (review.value.enabled && !document.hidden) timer = setInterval(() => void refresh(), REFRESH_MS)
	})
	onBeforeUnmount(() => { disposed = true; clearInterval(timer); document.removeEventListener('visibilitychange', visibilityChanged) })
	return { review, linkEnded, refresh, openDraft, submit }
}
