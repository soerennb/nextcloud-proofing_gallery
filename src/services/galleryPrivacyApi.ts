import axios from '@nextcloud/axios'
import { generateOcsUrl } from '@nextcloud/router'

/** Data export and permanent deletion of an archived gallery. */
const galleriesUrl = generateOcsUrl('/apps/proofing_gallery/api/v1/galleries')

export interface GalleryPrivacyPreview {
	galleryId: number
	title: string
	categories: Record<'feedback' | 'access' | 'operations' | 'processing', number>
	totalAppRows: number
	graceDays: number
	originalFilesAffected: false
	/** Whether deleting the gallery may also move its source folder to the owner's Nextcloud trash. */
	source: GallerySourceFolderOffer
	activeRequest: GalleryPurgeRequest | null
}

export type GallerySourceFolderReason = 'not_folder' | 'missing' | 'not_owned' | 'protected' | 'in_use' | 'no_trash'

export interface GallerySourceFolderOffer {
	available: boolean
	reason: GallerySourceFolderReason | null
	path: string | null
	bytes: number
}

export interface GalleryPurgeRequest {
	id: number
	status: 'scheduled' | 'running' | 'completed' | 'cancelled'
	executeAfter: number
	createdAt: number
	stage: number
	immediate: boolean
	deleteSource: boolean
}

/** A deletion the archive dialog scheduled, so the list can show it without a reload. */
export interface ScheduledDeletion { galleryId: number; request: GalleryPurgeRequest }

export async function fetchGalleryPrivacy(id: number): Promise<GalleryPrivacyPreview> {
	return (await axios.get<GalleryPrivacyPreview>(`${galleriesUrl}/${id}/privacy`)).data
}

export function galleryPrivacyExportUrl(id: number): string { return `${galleriesUrl}/${id}/privacy/export` }

// Schedules permanent deletion; an immediate deletion is usually `completed` when this returns.
export async function scheduleGalleryPurge(id: number, options: { immediate?: boolean; deleteSource?: boolean } = {}): Promise<GalleryPurgeRequest> {
	return (await axios.post<GalleryPurgeRequest>(`${galleriesUrl}/${id}/privacy/purge`, { immediate: options.immediate ?? false, deleteSource: options.deleteSource ?? false })).data
}

export async function cancelGalleryPurge(id: number, requestId: number): Promise<void> { await axios.delete(`${galleriesUrl}/${id}/privacy/purge/${requestId}`) }
