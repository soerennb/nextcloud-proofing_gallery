import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { PublicGalleryPage } from '../publicTypes.ts'

function pageChanged(previous: PublicGalleryPage | undefined, next: PublicGalleryPage): boolean {
	return !previous || previous.total !== next.total || previous.items.length !== next.items.length
		|| previous.items.some((item, index) => item.id !== next.items[index]?.id || item.etag !== next.items[index]?.etag)
}

// Poll only while visible, preserving the chunks already read while scrolling.
export function usePublicLiveUpdates(options: {
	snapshot: Ref<PublicGalleryPage | undefined>
	preserveWindow: () => boolean
	enabled: () => boolean
	busy: () => boolean
	url: () => string
	photoId: () => number | null
	apply: (page: PublicGalleryPage, photoId: number | null) => void
	applyVersions?: (page: PublicGalleryPage) => void
	mediaIds?: () => number[]
	versionsOnly?: boolean
	interval?: number
}) {
	const updateAvailable = ref(false)
	watch(options.snapshot, () => { updateAvailable.value = false }, { flush: 'sync' })
	let timer: ReturnType<typeof setInterval> | undefined
	let controller: AbortController | undefined
	async function refresh() {
		if (!options.enabled() || options.busy() || document.hidden || controller) return
		const url = options.url()
		const preserveWindow = options.preserveWindow()
		const photoId = options.photoId()
		const snapshot = options.snapshot.value
		const ids = options.versionsOnly || preserveWindow ? options.mediaIds?.() : undefined
		let pending: Array<number | null> = ids?.length ? [...new Set(ids)] : [photoId]
		if (preserveWindow && !options.versionsOnly && ids?.length) pending.unshift(null)
		const request = new AbortController()
		controller = request
		try {
			let page: PublicGalleryPage | undefined
			let versions: PublicGalleryPage | undefined
			do {
				const focus = pending.shift() ?? null
				const requestUrl = new URL(url, window.location.href)
				const versionRequest = options.versionsOnly || page !== undefined
				if (versionRequest) requestUrl.searchParams.set('mediaRefresh', 'true')
				if (ids?.length && versionRequest) requestUrl.searchParams.set('limit', '200')
				if ((!preserveWindow || versionRequest) && focus !== null) requestUrl.searchParams.set('focusId', String(focus))
				const read = () => fetch(requestUrl.toString(), { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal: request.signal })
				let response = await read()
				if (versionRequest && focus !== null && response.status === 404) {
					requestUrl.searchParams.delete('focusId')
					response = await read()
				}
				if (!response.ok) return
				const next = await response.json() as PublicGalleryPage
				const returned = new Set([...next.items, ...(next.s ?? [])].map(item => item.id))
				pending = pending.filter(id => id !== null && !returned.has(id))
				page ??= next
				versions = versions ? { ...versions, items: versions.items.concat(next.items), s: [...(versions.s ?? []), ...(next.s ?? [])] } : next
				if (request.signal.aborted || document.hidden || options.busy() || url !== options.url()) return
			} while (pending.length)
			if (document.hidden || options.busy() || url !== options.url() || preserveWindow !== options.preserveWindow() || snapshot !== options.snapshot.value) return
			if (options.versionsOnly) {
				if (photoId === options.photoId()) options.applyVersions?.(versions)
			} else if (preserveWindow) {
				options.applyVersions?.(versions)
				updateAvailable.value = pageChanged(options.snapshot.value, page)
			} else if (photoId === options.photoId()) options.apply(page, photoId)
		} catch { /* A transient outage keeps the last successful page and retries next tick. */ } finally { if (controller === request) controller = undefined }
	}
	function visibilityChanged() {
		if (document.hidden) controller?.abort()
		else void refresh()
	}
	onMounted(() => {
		if (!options.enabled()) return
		timer = setInterval(() => void refresh(), options.interval ?? 5000)
		document.addEventListener('visibilitychange', visibilityChanged)
	})
	onBeforeUnmount(() => {
		clearInterval(timer)
		controller?.abort()
		document.removeEventListener('visibilitychange', visibilityChanged)
	})
	return { refresh, updateAvailable }
}
