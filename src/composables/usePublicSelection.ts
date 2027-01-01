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
	onDraftSaved?(count: number): void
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
	const compareItems = computed(() => compareIds.value.map(id => mediaItems.value.find(item => item.id === id)).filter((item): item is MediaItem => !!item))
	const selectionMessage = ref('')
	const savingSelection = ref(false)
	/** The moment right after sending: how many photos went out and which one leads the thanks. */
	const sentMoment = ref<{ count: number; coverId: number } | null>(null)
	/**
	 * Sends the chosen photos under a name the page picks, so the client never has to invent one.
	 *
	 * @param name the selection name the studio sees
	 */
	async function saveSelection(name: string) {
		if (!name.trim() || selectedIds.value.length === 0) return
		savingSelection.value = true
		if (await options.mutate('selections', 'POST', {
			name,
			message: selectionMessage.value,
			fileIds: selectedIds.value,
		})) {
			if (options.onDraftSaved) options.onDraftSaved(selectedIds.value.length)
			else sentMoment.value = { count: selectedIds.value.length, coverId: selectedIds.value[0] }
			selectionMessage.value = ''
			selectedIds.value = []
			discardedIds.value = []
			selectionMode.value = false
			options.closePanel()
		}
		savingSelection.value = false
	}

	function toggleSelection(item: MediaItem) {
		selectedIds.value = selectedIds.value.includes(item.id)
			? selectedIds.value.filter(id => id !== item.id)
			: [...selectedIds.value, item.id]
	}

	function startSelectionMode(forDownload = false) {
		downloadIntent.value = forDownload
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

	function toggleCompare(item: MediaItem) {
		if (settings.value.mode !== 'collaboration') return
		compareIds.value = compareIds.value.includes(item.id)
			? compareIds.value.filter(id => id !== item.id)
			: compareIds.value.length < 4 ? [...compareIds.value, item.id] : compareIds.value
		if (!options.preview) safelyStore(() => localStorage.setItem(`proofing-gallery-compare:${options.token}`, JSON.stringify(compareIds.value)))
	}
	// The kept photo stays selected; the others it was compared with leave the selection and the table closes.
	function keepCompared(fileId: number) {
		const others = compareIds.value.filter(id => id !== fileId)
		selectedIds.value = selectedIds.value.filter(id => !others.includes(id))
		compareIds.value = [fileId]
		if (!options.preview) safelyStore(() => localStorage.setItem(`proofing-gallery-compare:${options.token}`, JSON.stringify(compareIds.value)))
		compareOpen.value = false
	}
	return { downloadIntent, discardedCount, keepCompared, sentMoment, selectedIds, selectionMode, discardedIds, undoDiscardSelection, discardSelection, forgetDiscardedSelection, compareIds, compareOpen, compareItems, selectionMessage, savingSelection, saveSelection, toggleSelection, startSelectionMode, finishSelectionMode, openSelectionCompare, toggleCompare }
}
