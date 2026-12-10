import { generateUrl } from '@nextcloud/router'

export function ownerCoverPreviewUrl(id: number, revision: number): string {
	return generateUrl(`/apps/proofing_gallery/media/${id}/cover-preview?v=${revision}`)
}

interface CoverSource {
	coverFileId?: number | null
	mediaSummary: { total: number; countState?: string; coverFileId: number | null }
}

// Requests a cover only when the gallery can have one, so empty or unavailable sources do not log 404s.
export function galleryHasCoverPreview(gallery: CoverSource): boolean {
	const media = gallery.mediaSummary
	if (media.countState === 'unavailable') return false
	if (gallery.coverFileId) return true
	if (media.countState === 'ready') return media.total > 0
	return Boolean(media.coverFileId)
}
