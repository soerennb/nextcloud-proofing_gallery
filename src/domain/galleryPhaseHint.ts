import { t } from '../l10n.ts'

import type { GalleryPhase } from './galleryPhase.ts'

// Kept apart from galleryPhase.ts so the eager dashboard bundle carries only the short labels.
// `collectsResults` is false for presentation and delivery galleries, which never receive client results.
export function galleryPhaseHint(phase: GalleryPhase, context: { publishReady?: boolean; event?: boolean; collectsResults?: boolean } = {}): string {
	if (phase === 'draft' && context.publishReady) {
		return context.event
			? t('proofing_gallery', 'Check the participants and their personal links in Event delivery.')
			: t('proofing_gallery', 'Check link protection and download permissions, then publish the gallery.')
	}
	if (phase === 'shared' && context.event) return t('proofing_gallery', 'Participants open the gallery with the personal links from Event delivery.')
	if (phase === 'shared' && context.collectsResults === false) return t('proofing_gallery', 'The gallery is shared with your client.')
	return {
		draft: t('proofing_gallery', 'Add photos and design the gallery, then share it.'),
		preparing: t('proofing_gallery', 'Finish the preparation and send the link to your client.'),
		shared: t('proofing_gallery', 'The gallery is shared. New client results will appear here.'),
		responded: t('proofing_gallery', 'Your client sent results. Review them and complete the gallery.'),
		completed: t('proofing_gallery', 'The gallery is complete. Archiving and deletion periods now count from today.'),
		archived: t('proofing_gallery', 'The gallery is archived and its links are paused.'),
	}[phase]
}
