import { t } from '@nextcloud/l10n'

import type { GalleryPhase } from './galleryPhase.ts'

// Kept apart from galleryPhase.ts so the eager dashboard bundle carries only the short labels.
export function galleryPhaseHint(phase: GalleryPhase): string {
	return {
		draft: t('proofing_gallery', 'Add photos and design the gallery, then share it.'),
		preparing: t('proofing_gallery', 'Finish the preparation and send the link to your client.'),
		shared: t('proofing_gallery', 'The gallery is shared. New client results will appear here.'),
		responded: t('proofing_gallery', 'Your client sent results. Review them and complete the gallery.'),
		completed: t('proofing_gallery', 'The gallery is complete. Archiving and deletion periods now count from today.'),
		archived: t('proofing_gallery', 'The gallery is archived and its links are paused.'),
	}[phase]
}
