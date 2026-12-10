import { t } from '@nextcloud/l10n'

import type { GalleryKind, GalleryPurpose } from '../types.ts'

// One name per gallery kind across the wizard, the gallery list, its filter and the workspace header.
export const galleryKindLabels: Record<GalleryKind, string> = {
	delivery: t('proofing_gallery', 'Deliver finished photos'),
	showcase: t('proofing_gallery', 'Present photos'),
	selection: t('proofing_gallery', 'Collect a selection'),
	proofing: t('proofing_gallery', 'Review together'),
	uploads: t('proofing_gallery', 'Receive files'),
	event: t('proofing_gallery', 'Event delivery'),
	photobooth: t('proofing_gallery', 'Photo booth'),
	custom: t('proofing_gallery', 'Custom setup'),
}

// A photo booth or event delivery is its own kind even though it stores a regular purpose.
export function galleryKind(gallery: { purpose: GalleryPurpose; deliveryMode: 'standard' | 'event'; photoBooth?: boolean }): GalleryKind {
	if (gallery.photoBooth) return 'photobooth'
	if (gallery.deliveryMode === 'event') return 'event'
	return gallery.purpose
}
