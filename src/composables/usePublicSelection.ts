import { computed, ref, watch } from 'vue'
import type { Ref } from 'vue'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { MediaItem } from '../publicTypes.ts'
import { loadPublicGalleryCompareIds, loadPublicSelectionDraft, safelyStore, selectionDraftStorageKey } from '../domain/publicGalleryPreferences.ts'

export function usePublicSelection(options: {
	token: string
	preview: boolean
	settings: Ref<GallerySettings>
	mediaItems: Ref<MediaItem[]>
	closePanel(): void
	mutate(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<boolean>
}) {
	const { settings, mediaItems } = options
	const persistDraft = !options.preview && settings.value.mode === 'collaboration'
	// A started selection survives a reload: clients often pause and come back to the link later.
	const selectedIds = ref<number[]>(persistDraft ? loadPublicSelectionDraft(options.token) : [])
	const selectionMode = ref(selectedIds.value.length > 0)
	/** Photos the client just cleared; kept briefly so the discard can be undone. */
	const discardedIds = ref<number[]>([])
	if (persistDraft) {
		watch(selectedIds, ids => safelyStore(() => ids.length
			? localStorage.setItem(selectionDraftStorageKey(options.token), JSON.stringify(ids))
			: localStorage.removeItem(selectionDraftStorageKey(options.token))))
	}
	const compareIds = ref<number[]>(!options.preview && settings.value.mode === 'collaboration' ? loadPublicGalleryCompareIds(options.token) : [])
	const compareOpen = ref(false)
	const compareItems = computed(() => compareIds.value.map(id => mediaItems.value.find(item => item.id === id)).filter((item): item is MediaItem => !!item))
	const selectionName = ref('')
	const selectionMessage = ref('')
	const savingSelection = ref(false)
	/** The moment right after sending: how many photos went out and which one leads the thanks. */
	const sentMoment = ref<{ count: number; coverId: number } | null>(null)
	async function saveSelection() {
		if (!selectionName.value.trim() || selectedIds.value.length === 0) return
		savingSelection.value = true
		if (await options.mutate('selections', 'POST', {
			name: selectionName.value,
			message: selectionMessage.value,
			fileIds: selectedIds.value,
		})) {
			sentMoment.value = { count: selectedIds.value.length, coverId: selectedIds.value[0] }
			selectionName.value = ''
			selectionMessage.value = ''
			selectedIds.value = []
			discardedIds.value = []
			selectionMode.value = false
			options.closePanel()
		}
		savingSelection.value = false
	}

	function prepareSave(defaultName: string): boolean {
		if (selectedIds.value.length === 0) return false
		if (!selectionName.value.trim()) selectionName.value = defaultName
		return true
	}

	function toggleSelection(item: MediaItem) {
		selectedIds.value = selectedIds.value.includes(item.id)
			? selectedIds.value.filter(id => id !== item.id)
			: [...selectedIds.value, item.id]
	}

	function startSelectionMode() {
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
	return { discardedCount, keepCompared, sentMoment, selectedIds, selectionMode, discardedIds, undoDiscardSelection, discardSelection, forgetDiscardedSelection, compareIds, compareOpen, compareItems, selectionName, selectionMessage, savingSelection, saveSelection, prepareSave, toggleSelection, startSelectionMode, finishSelectionMode, openSelectionCompare, toggleCompare }
}
