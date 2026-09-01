import axios from '@nextcloud/axios'
import { generateOcsUrl } from '@nextcloud/router'

import type { GalleryPublicLink, PublicLinkPolicy } from '../types.ts'

const galleriesUrl = generateOcsUrl('/apps/proofing_gallery/api/v1/galleries')

export interface EventFolderPreview { path: string; name: string; mediaCount: number }
export interface EventRecipient {
	id: number
	folderPath: string
	name: string
	email: string | null
	locale: 'de' | 'en' | null
	status: 'draft' | 'published' | 'invited' | 'failed'
	invitedAt: number | null
	link: GalleryPublicLink | null
}
export interface EventOverview {
	folders: EventFolderPreview[]
	suggested: boolean
	items: EventRecipient[]
	summary: { total: number; draft: number; published: number; invited: number; failed: number }
}

export async function fetchEventOverview(id: number): Promise<EventOverview> {
	return (await axios.get<EventOverview>(`${galleriesUrl}/${id}/event`)).data
}

export async function createEventRecipients(id: number, payload: {
	sharedRoots: string[]
	recipients: Array<{ folderPath: string; name: string; email: string; locale: 'de' | 'en' | null; pin: string }>
	policy?: PublicLinkPolicy
	expiresAt?: string | null
}): Promise<EventOverview & { created: number; skipped: number }> {
	return (await axios.post(`${galleriesUrl}/${id}/event/recipients`, payload)).data
}

export async function inviteEventRecipient(id: number, recipientId: number, message = ''): Promise<EventOverview> {
	return (await axios.post(`${galleriesUrl}/${id}/event/recipients/${recipientId}/invite`, { message })).data
}
