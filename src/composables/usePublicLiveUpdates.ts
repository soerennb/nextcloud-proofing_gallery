import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { PublicGalleryPage } from '../publicTypes.ts'

function pageChanged(previous: PublicGalleryPage | undefined, next: PublicGalleryPage): boolean {
	return !previous || previous.total !== next.total || previous.items.length !== next.items.length
		|| previous.items.some((item, index) => item.id !== next.items[index]?.id || item.etag !== next.items[index]?.etag)
}

type RefreshRequest = {
	url: string
	preserveWindow: boolean
	versionsOnly: boolean
	photoId: number | null
	ids: number[] | undefined
	signal: AbortSignal
}

async function readMediaPage(request: RefreshRequest, focus: number | null, versionRequest: boolean): Promise<PublicGalleryPage | undefined> {
	const url = new URL(request.url, window.location.href)
	if (versionRequest) url.searchParams.set('mediaRefresh', 'true')
	if (request.ids?.length && versionRequest) url.searchParams.set('limit', '200')
	if ((!request.preserveWindow || versionRequest) && focus !== null) url.searchParams.set('focusId', String(focus))
	const read = () => fetch(url.toString(), { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal: request.signal })
	let response = await read()
	if (versionRequest && focus !== null && response.status === 404) {
		url.searchParams.delete('focusId')
		response = await read()
	}
	return response.ok ? response.json() as Promise<PublicGalleryPage> : undefined
}

function mergeVersionPages(previous: PublicGalleryPage | undefined, next: PublicGalleryPage): PublicGalleryPage {
	if (!previous) return next
	return { ...previous, items: previous.items.concat(next.items), s: [...(previous.s ?? []), ...(next.s ?? [])] }
}

async function refreshPages(request: RefreshRequest, current: () => boolean) {
	const ids = request.ids
	let pending: Array<number | null> = ids?.length ? [...new Set(ids)] : [request.photoId]
	if (request.preserveWindow && !request.versionsOnly && ids?.length) pending.unshift(null)
	let page: PublicGalleryPage | undefined
	let versions: PublicGalleryPage | undefined
	do {
		const focus = pending.shift() ?? null
		const next = await readMediaPage(request, focus, request.versionsOnly || page !== undefined)
		if (!next) return
		const returned = new Set([...next.items, ...(next.s ?? [])].map(item => item.id))
		pending = pending.filter(id => id !== null && !returned.has(id))
		page ??= next
		versions = mergeVersionPages(versions, next)
		if (!current()) return
	} while (pending.length)
	return { page, versions }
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
	function applyRefresh(page: PublicGalleryPage, versions: PublicGalleryPage, preserveWindow: boolean, photoId: number | null) {
		if (options.versionsOnly) {
			if (photoId === options.photoId()) options.applyVersions?.(versions)
		} else if (preserveWindow) {
			options.applyVersions?.(versions)
			updateAvailable.value = pageChanged(options.snapshot.value, page)
		} else if (photoId === options.photoId()) options.apply(page, photoId)
	}
	async function refresh() {
		if (!options.enabled() || options.busy() || document.hidden || controller) return
		const url = options.url(), preserveWindow = options.preserveWindow(), photoId = options.photoId(), snapshot = options.snapshot.value
		const ids = options.versionsOnly || preserveWindow ? options.mediaIds?.() : undefined
		const request = new AbortController()
		controller = request
		const current = () => !request.signal.aborted && !document.hidden && !options.busy() && url === options.url()
		const sameWindow = () => preserveWindow === options.preserveWindow() && snapshot === options.snapshot.value
		try {
			const result = await refreshPages({ url, preserveWindow, photoId, ids, versionsOnly: options.versionsOnly === true, signal: request.signal }, current)
			if (!result || !current() || !sameWindow()) return
			applyRefresh(result.page, result.versions, preserveWindow, photoId)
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
