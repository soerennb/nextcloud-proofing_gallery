import { loadState } from '@nextcloud/initial-state'
import { t } from '@nextcloud/l10n'
import { ref } from 'vue'

import { decideReleaseHighlights } from '../domain/releaseHighlights.ts'
import type { ReleaseHighlights } from '../domain/releaseHighlights.ts'
import { fetchUserPreferences, updateUserPreferences } from '../services/projectApi.ts'

/**
 * Shows the highlights of a new release once per user.
 *
 * @param options Callbacks into the Studio shell.
 * @param options.openNews Opens the What's new page.
 * @param options.notifyError Shows an error toast.
 */
export function useReleaseHighlights(options: { openNews: () => void; notifyError: (message: string) => void }) {
	const highlightRelease = ref<{ version: string; release: ReleaseHighlights } | null>(null)
	let checked = false

	/**
	 * Runs once per visit, after the first gallery page tells whether this person has used the Studio before.
	 *
	 * @param hasGalleries Whether the person owns or manages galleries.
	 */
	async function checkReleaseHighlights(hasGalleries: boolean) {
		if (checked) return
		checked = true
		try {
			const { preferences } = await fetchUserPreferences()
			const decision = decideReleaseHighlights(preferences.releaseHighlights, loadState<string>('proofing_gallery', 'appVersion', ''), hasGalleries)
			if (decision.action === 'show') highlightRelease.value = { version: decision.version, release: decision.release }
			else if (decision.action === 'record') await updateUserPreferences({ releaseHighlights: { ...preferences.releaseHighlights, seenVersion: decision.version } })
		} catch {
			// Highlights are a courtesy; a failed request must not disturb the Studio.
		}
	}

	/**
	 * Remembers the release and the switch, and optionally opens the full list.
	 *
	 * @param result What the person chose in the dialog.
	 * @param result.keepShowing Whether highlights appear after later updates.
	 * @param result.readMore Whether to open the What's new page.
	 */
	async function closeReleaseHighlights(result: { keepShowing: boolean; readMore: boolean }) {
		const version = highlightRelease.value?.version
		highlightRelease.value = null
		if (result.readMore) options.openNews()
		if (version === undefined) return
		try {
			await updateUserPreferences({ releaseHighlights: { enabled: result.keepShowing, seenVersion: version } })
		} catch {
			options.notifyError(t('proofing_gallery', 'Your choice could not be saved. The highlights may appear again.'))
		}
	}

	return { highlightRelease, checkReleaseHighlights, closeReleaseHighlights }
}
