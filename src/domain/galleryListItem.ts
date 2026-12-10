import type { Gallery, GalleryListItem } from '../types.ts'

export function toGalleryListItem(gallery: Gallery): GalleryListItem {
	return {
		id: gallery.id,
		title: gallery.title,
		status: gallery.status,
		mode: gallery.settings.mode,
		sourceType: gallery.sourceType,
		deliveryMode: gallery.deliveryMode,
		purpose: gallery.purpose,
		photoBooth: gallery.photoBooth ?? false,
		workflowState: gallery.workflowState,
		createdAt: gallery.createdAt,
		updatedAt: gallery.updatedAt,
		revision: gallery.revision,
		coverFileId: gallery.settings.presentation.coverFileId,
		lifecycleNextAt: gallery.lifecycleNextAt ?? null,
		mediaSummary: gallery.mediaSummary,
		permissions: gallery.permissions,
		attention: gallery.attention ?? null,
	}
}
