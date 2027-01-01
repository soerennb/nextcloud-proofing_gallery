import { nextTick, onBeforeUnmount, ref } from 'vue'
import type { Ref } from 'vue'
import { continuationStorageKey, loadPublicGalleryContinuation, safelyStore } from '../domain/publicGalleryPreferences.ts'
import type { usePublicGalleryPage } from './usePublicGalleryPage.ts'

export function usePublicGalleryScroll(options: {
	token: string
	preview: boolean
	enabled: Ref<boolean>
	pageState: ReturnType<typeof usePublicGalleryPage>
	location(): { path: string; page: number; photoId: number | null }
}) {
	const { pageState } = options
	const continuation = ref(options.preview ? null : loadPublicGalleryContinuation(options.token))
	const continueVisible = ref(!!(continuation.value && continuation.value.scrollY > 240))
	const restoring = ref(false)
	let scrollTimer: number | undefined

	function rememberPosition(scrollY: number, fileId: number | null) {
		const { path, page } = options.location()
		continuation.value = { scrollY, fileId, path, page, lastPage: options.enabled.value ? pageState.lastPage.value : undefined }
		if (!options.preview) safelyStore(() => localStorage.setItem(continuationStorageKey(options.token), JSON.stringify(continuation.value)))
	}

	function onContentScroll(scrollTop: number) {
		// While the offer to continue is visible, scrolling must not overwrite the place it leads to.
		if (options.preview || restoring.value || continueVisible.value) return
		window.clearTimeout(scrollTimer)
		scrollTimer = window.setTimeout(() => {
			rememberPosition(scrollTop, options.location().photoId ?? continuation.value?.fileId ?? null)
		}, 80)
	}

	async function restoreBatches(lastPage: number | undefined) {
		if (lastPage === undefined || !options.enabled.value) return
		restoring.value = true
		try {
			while (pageState.lastPage.value < lastPage) {
				if (!options.enabled.value || !await pageState.append()) break
			}
		} finally {
			restoring.value = false
		}
	}

	/**
	 * Returns to the saved place; the page loads its folder first, then the remembered batches follow.
	 *
	 * @param open loads the saved folder and photo and calls `scroll` once the page is there
	 */
	async function resumeViewing(open: (saved: NonNullable<typeof continuation.value>, scroll: () => Promise<void>) => Promise<void>) {
		const saved = continuation.value
		if (!saved) return
		continueVisible.value = false
		await open(saved, async () => {
			await restoreBatches(saved.lastPage)
			await nextTick()
			requestAnimationFrame(() => window.scrollTo({ top: saved.scrollY, behavior: 'smooth' }))
			await nextTick()
		})
	}

	onBeforeUnmount(() => window.clearTimeout(scrollTimer))
	return { continuation, continueVisible, rememberPosition, onContentScroll, restoreBatches, resumeViewing, restoring }
}
