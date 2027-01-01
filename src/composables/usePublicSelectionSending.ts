import { t } from '../l10n.ts'
import type { Ref } from 'vue'
import type { GuestIdentity } from '../publicTypes.ts'

export function usePublicSelectionSending(options: {
	guest: Ref<GuestIdentity | null>
	selectedCount: Ref<number>
	openForm(): void
	join(identity: { displayName: string; email: string }): Promise<void>
	save(name: string, submit: boolean): Promise<void>
	startSelecting(): void
}) {
	function openSendSelection() {
		if (options.selectedCount.value > 0) options.openForm()
	}

	// From a saved draft: show its photos ticked again and ask for the final word.
	function sendDraft() {
		options.startSelecting()
		openSendSelection()
	}

	async function sendSelection(identity: { displayName: string; email: string } | null, submit = true) {
		if (identity) await options.join(identity)
		const sender = options.guest.value?.displayName
		if (identity && !sender) return
		await options.save(sender ? t('proofing_gallery', 'Selection by {name}', { name: sender }) : t('proofing_gallery', 'My selection'), submit)
	}

	return { openSendSelection, sendDraft, sendSelection }
}
