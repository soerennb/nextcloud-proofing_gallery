import { computed, ref, watch } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { GuestIdentity, PublicReviewState } from '../publicTypes.ts'
import { guestUploadCount } from './useGuestUploads.ts'
import { reviewIsOpen } from '../domain/publicGalleryStatus.ts'
import type { PublicGalleryStatus } from '../domain/publicGalleryStatus.ts'

// The public page has one bottom bar at a time: the selection bar for review galleries,
// otherwise the upload bar for upload albums, which usually run in presentation mode.
export function usePublicBottomBars(options: {
	preview: boolean
	/** Without photos there is nothing to choose, so the selection bar stays away. */
	empty: Ref<boolean>
	token: string
	settings: Ref<GallerySettings>
	downloadScope: Ref<string>
	selectionMode: Ref<boolean>
	selectedIds: Ref<number[]>
	savingSelection: Ref<boolean>
	review: Ref<PublicReviewState>
	status: Ref<PublicGalleryStatus | null>
	hidden: ComputedRef<boolean>
	guest: Ref<GuestIdentity | null>
	nonce: Ref<string>
	guestDialogOpen: Ref<boolean>
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
}) {
	const guestDialogPurpose = ref<'feedback' | 'upload'>('feedback')
	watch(options.guestDialogOpen, open => { if (!open) guestDialogPurpose.value = 'feedback' })

	const selectionBar = computed(() => ({
		selecting: options.selectionMode.value,
		selectedCount: options.selectedIds.value.length,
		canSave: !options.empty.value && options.settings.value.mode === 'collaboration' && options.settings.value.review?.selections !== false && !['delivery', 'complete'].includes(options.status.value?.tone ?? ''),
		canDownload: ['selection', 'all'].includes(options.downloadScope.value),
		saving: options.savingSelection.value,
		review: options.review.value,
		status: options.status.value,
	}))
	// The lightbox offers the same album selection as the grid: while the guest chooses, or wherever the gallery collects one.
	const lightboxSelection = computed(() => ({
		enabled: selectionBar.value.selecting || (selectionBar.value.canSave && (!options.review.value.enabled || reviewIsOpen(options.review.value.current))),
		ids: options.selectedIds.value,
		rules: options.review.value.enabled ? options.review.value.rules : { minimum: 0, maximum: 0 },
	}))
	const selectionBarVisible = computed(() => selectionBar.value.selecting || selectionBar.value.canSave)
	const guestUploadBar = computed(() => options.preview || !options.settings.value.delivery.guestUploads || selectionBarVisible.value
		? null
		: { guest: options.guest.value, nonce: options.nonce.value, token: options.token, request: options.request })

	const uploadedCount = ref(options.preview ? 0 : guestUploadCount(options.token))

	function identifyForUpload() {
		guestDialogPurpose.value = 'upload'
		options.guestDialogOpen.value = true
	}

	return { uploadedCount, selectionBar, lightboxSelection, guestUploadBar, guestDialogPurpose, identifyForUpload }
}
