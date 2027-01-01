import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { MediaItem } from '../publicTypes.ts'
import { loadPublicGalleryCompareIds, loadPublicSelectionDraft, readBrowserStorage, safelyStore, selectionDraftStorageKey } from '../domain/publicGalleryPreferences.ts'

export function usePublicSelection(options: {
	token: string
	preview: boolean
	settings: Ref<GallerySettings>
	mediaItems: Ref<MediaItem[]>
	closePanel(): void
	/** Present for links with a review round: a selection is saved as a draft first and sent separately. */
	review?: {
		openDraft(): { fileIds: number[]; message: string } | null
		submit(): Promise<boolean>
		refresh(): Promise<void>
	}
	mutate(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<boolean>
}) {
	const { settings, mediaItems } = options
	const persistDraft = !options.preview && settings.value.mode === 'collaboration'
	// A started selection survives a reload: clients often pause and come back to the link later.
	const selectedIds = ref<number[]>(persistDraft ? loadPublicSelectionDraft(options.token) : [])
	const intentKey = selectionDraftStorageKey(options.token) + ':intent'
	const intent = selectedIds.value.length ? readBrowserStorage('session', intentKey) : null
	const downloadIntent = ref(intent === 'download' && ['selection', 'all'].includes(settings.value.delivery.downloadScope))
	const selectionMode = ref(downloadIntent.value || intent === 'feedback')
	/** Photos the client just cleared; kept briefly so the discard can be undone. */
	const discardedIds = ref<number[]>([])
	if (persistDraft) {
		watch([selectionMode, downloadIntent, selectedIds], ([active, download, ids]) => safelyStore(() => active && ids.length
			? sessionStorage.setItem(intentKey, download ? 'download' : 'feedback')
			: sessionStorage.removeItem(intentKey)))
		watch(selectedIds, ids => safelyStore(() => ids.length
			? localStorage.setItem(selectionDraftStorageKey(options.token), JSON.stringify(ids))
			: localStorage.removeItem(selectionDraftStorageKey(options.token))))
	}
	const compareIds = ref<number[]>(!options.preview && settings.value.mode === 'collaboration' ? loadPublicGalleryCompareIds(options.token) : [])
	const compareOpen = ref(false)
	// Photos chosen on another page or in another folder stay comparable after that list is gone.
	const chosenItems = new Map<number, MediaItem>()
	const compareItems = computed(() => compareIds.value.map(id => mediaItems.value.find(item => item.id === id) ?? chosenItems.get(id)).filter((item): item is MediaItem => !!item))
	const selectionMessage = ref('')
	const savingSelection = ref(false)
	/** The moment right after sending: how many photos went out and which one leads the thanks. */
	const sentMoment = ref<{ count: number; coverId: number } | null>(null)
	/**
	 * Sends the chosen photos under a name the page picks, so the client never has to invent one.
	 *
	 * @param name the selection name the studio sees
	 * @param submit whether to send it, or only keep it as a draft of the review round
	 */
	async function saveSelection(name: string, submit = true) {
		if (!name.trim() || selectedIds.value.length === 0) return
		savingSelection.value = true
		const fileIds = selectedIds.value
		// Until the round has accepted it, the choice stays ticked, so a failed send never costs the work.
		const saved = await options.mutate('selections', 'POST', { name, message: selectionMessage.value, fileIds })
		const done = saved && (!options.review || !submit || await options.review.submit())
		if (options.review && (!saved || !submit)) await options.review.refresh()
		if (done) {
			if (submit) sentMoment.value = { count: fileIds.length, coverId: fileIds[0] }
			selectionMessage.value = ''
			selectedIds.value = []
			discardedIds.value = []
			selectionMode.value = false
			options.closePanel()
		}
		savingSelection.value = false
	}

	function toggleSelection(item: MediaItem) {
		chosenItems.set(item.id, item)
		selectedIds.value = selectedIds.value.includes(item.id)
			? selectedIds.value.filter(id => id !== item.id)
			: [...selectedIds.value, item.id]
	}

	function startSelectionMode(forDownload = false) {
		downloadIntent.value = forDownload
		// A saved draft, or a selection the photographer returned, is continued rather than started over.
		const draft = forDownload || selectedIds.value.length ? null : options.review?.openDraft()
		if (draft) {
			selectedIds.value = draft.fileIds
			selectionMessage.value = draft.message
		}
		selectionMode.value = true
		options.closePanel()
	}

	/** Done leaves selection mode and keeps the chosen photos, so the client can continue later. */
	function finishSelectionMode() {
		selectionMode.value = false
	}

	// The undo toast keeps showing this count while it fades out, after the discarded list is cleared.
	const discardedCount = ref(0)
	function discardSelection() {
		if (selectedIds.value.length === 0) return
		discardedCount.value = selectedIds.value.length
		discardedIds.value = selectedIds.value
		selectionMode.value = false
		selectedIds.value = []
	}

	function undoDiscardSelection() {
		if (discardedIds.value.length === 0) return
		selectedIds.value = discardedIds.value
		selectionMode.value = true
		discardedIds.value = []
		options.closePanel()
	}

	function forgetDiscardedSelection() {
		discardedIds.value = []
	}

	function openSelectionCompare() {
		if (settings.value.mode !== 'collaboration' || selectedIds.value.length < 2) return
		compareIds.value = selectedIds.value.slice(0, 4)
		if (!options.preview) safelyStore(() => localStorage.setItem(`proofing-gallery-compare:${options.token}`, JSON.stringify(compareIds.value)))
		compareOpen.value = true
	}

	function leaveComparison(ids: number[]) {
		selectedIds.value = selectedIds.value.filter(id => !ids.includes(id))
		compareIds.value = compareIds.value.filter(id => !ids.includes(id))
		if (!options.preview) safelyStore(() => localStorage.setItem(`proofing-gallery-compare:${options.token}`, JSON.stringify(compareIds.value)))
		if (compareItems.value.length < 2) compareOpen.value = false
	}
	/**
	 * Keeps one photo and drops the ones it was shown against. Photos that were not on screen stay
	 * selected and come up next, so small screens decide pair by pair.
	 *
	 * @param fileId the preferred photo
	 * @param shownIds the photos that were visible together
	 */
	function keepCompared(fileId: number, shownIds: number[]) { leaveComparison(shownIds.filter(id => id !== fileId)) }
	function removeCompared(fileId: number) { leaveComparison([fileId]) }
	return { downloadIntent, discardedCount, keepCompared, sentMoment, selectedIds, selectionMode, discardedIds, undoDiscardSelection, discardSelection, forgetDiscardedSelection, compareIds, compareOpen, compareItems, selectionMessage, savingSelection, saveSelection, toggleSelection, startSelectionMode, finishSelectionMode, openSelectionCompare, removeCompared }
}
