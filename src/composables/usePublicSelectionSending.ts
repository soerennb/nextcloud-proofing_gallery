import { t } from '@nextcloud/l10n'
import { computed, watch } from 'vue'
import type { Ref } from 'vue'
import type { CollaborationState } from '../publicTypes.ts'

export interface SentSelection { name: string; count: number; status: 'open' | 'completed'; sentAt: number }

// Sending a selection asks who is sending first, so the identity dialog never covers a filled-in form,
// and the guest's latest selection stays visible after it was sent.
export function usePublicSelectionSending(options: {
	preview: boolean
	guest: Ref<unknown>
	guestDialogOpen: Ref<boolean>
	collaboration: Ref<CollaborationState | null>
	prepareSave(defaultName: string): boolean
	openForm(): void
}) {
	let awaitingIdentity = false

	function openSendSelection() {
		if (!options.prepareSave(t('proofing_gallery', 'My selection'))) return
		if (options.guest.value || options.preview) {
			options.openForm()
			return
		}
		awaitingIdentity = true
		options.guestDialogOpen.value = true
	}

	watch(options.guest, identity => {
		if (identity && awaitingIdentity) options.openForm()
		if (identity) awaitingIdentity = false
	})
	watch(options.guestDialogOpen, open => { if (!open && !options.guest.value) awaitingIdentity = false })

	const lastSentSelection = computed<SentSelection | null>(() => {
		let latest: CollaborationState['selections'][number] | null = null
		for (const selection of options.collaboration.value?.selections ?? []) {
			if (selection.mine && (latest === null || selection.updatedAt > latest.updatedAt)) latest = selection
		}
		return latest === null ? null : { name: latest.name, count: latest.fileIds.length, status: latest.status, sentAt: latest.updatedAt }
	})

	return { openSendSelection, lastSentSelection }
}
