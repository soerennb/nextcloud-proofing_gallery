import { t } from '../l10n.ts'
import { computed } from 'vue'
import type { Ref } from 'vue'
import type { CollaborationState, GuestIdentity } from '../publicTypes.ts'

export interface SentSelection { name: string; count: number; status: 'open' | 'completed'; sentAt: number }

// Sending is one step: the send form asks for the sender's name itself when the guest is unknown, and the
// selection is named after its sender. The guest's latest selection stays visible after it was sent.
export function usePublicSelectionSending(options: {
	guest: Ref<GuestIdentity | null>
	collaboration: Ref<CollaborationState | null>
	selectedCount: Ref<number>
	openForm(): void
	join(identity: { displayName: string; email: string }): Promise<void>
	save(name: string): Promise<void>
}) {
	function openSendSelection() {
		if (options.selectedCount.value > 0) options.openForm()
	}

	async function sendSelection(identity: { displayName: string; email: string } | null) {
		if (identity) await options.join(identity)
		const sender = options.guest.value?.displayName
		if (identity && !sender) return
		await options.save(sender ? t('proofing_gallery', 'Selection by {name}', { name: sender }) : t('proofing_gallery', 'My selection'))
	}
	const lastSentSelection = computed<SentSelection | null>(() => {
		let latest: CollaborationState['selections'][number] | null = null
		for (const selection of options.collaboration.value?.selections ?? []) {
			if (selection.mine && (latest === null || selection.updatedAt > latest.updatedAt)) latest = selection
		}
		return latest === null ? null : { name: latest.name, count: latest.fileIds.length, status: latest.status, sentAt: latest.updatedAt }
	})

	return { openSendSelection, sendSelection, lastSentSelection }
}
