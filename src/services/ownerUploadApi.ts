import axios from '@nextcloud/axios'
import { generateOcsUrl } from '@nextcloud/router'

import type { MediaItem } from '../types.ts'

interface OwnerUploadSession {
	id: string
	chunkSize: number
	chunks: number
	uploadedChunks: number[]
}

interface UploadBusyResponse {
	status?: number
	data?: { code?: string }
	headers?: Record<string, string | undefined>
}

export type UploadConflictStrategy = 'rename' | 'overwrite' | 'skip'
export interface UploadResolution {
	conflict: UploadConflictStrategy
	expectedFileId?: number
	expectedEtag?: string
}

const galleriesUrl = generateOcsUrl('/apps/proofing_gallery/api/v1/galleries')

export async function uploadGalleryMedia(
	galleryId: number,
	file: File,
	path = '',
	onProgress?: (loaded: number, total: number) => void,
	resolution: UploadResolution = { conflict: 'rename' },
	resolveStaleConflict?: () => Promise<UploadResolution | null>,
): Promise<MediaItem | null> {
	const resolutionKey = `${resolution.conflict}:${resolution.expectedFileId ?? ''}:${resolution.expectedEtag ?? ''}`
	const storageKey = `proofing-gallery:owner-upload:${galleryId}:${path}:${file.name}:${file.size}:${file.lastModified}:${resolutionKey}`
	const session = await getOrCreateSession(galleryId, storageKey, file, path, resolution)
	await uploadChunks(galleryId, session, file, onProgress)
	const data = await finalizeResolvedUpload(galleryId, session.id, resolveStaleConflict)
	window.localStorage.removeItem(storageKey)
	return data.item ?? null
}

async function uploadChunks(galleryId: number, session: OwnerUploadSession, file: File, onProgress?: (loaded: number, total: number) => void): Promise<void> {
	const uploaded = new Set(session.uploadedChunks)
	let completedBytes = 0
	for (let index = 0; index < session.chunks; index++) {
		const start = index * session.chunkSize
		const end = Math.min(file.size, start + session.chunkSize)
		if (uploaded.has(index)) {
			completedBytes += end - start
			onProgress?.(completedBytes, file.size)
			continue
		}
		const chunk = file.slice(start, end)
		await axios.put(`${galleriesUrl}/${galleryId}/owner-uploads/${session.id}/chunks/${index}`, chunk, {
			headers: { 'Content-Type': 'application/octet-stream' },
			onUploadProgress: event => onProgress?.(completedBytes + event.loaded, file.size),
		})
		completedBytes += chunk.size
		onProgress?.(completedBytes, file.size)
	}

}

async function finalizeResolvedUpload(galleryId: number, uploadId: string, resolveStaleConflict?: () => Promise<UploadResolution | null>): Promise<{ status: 'completed' | 'skipped'; item?: MediaItem }> {
	for (;;) {
		try {
			return await finalizeUpload(galleryId, uploadId)
		} catch (error) {
			const response = (error as { response?: UploadBusyResponse }).response
			if (response?.status !== 409 || response.data?.code !== 'upload_conflict' || !resolveStaleConflict) throw error
			const updated = await resolveStaleConflict()
			if (updated === null) throw error
			await axios.put(`${galleriesUrl}/${galleryId}/owner-uploads/${uploadId}/resolution`, updated)
		}
	}
}

export async function fetchOwnerUploadConflicts(galleryId: number, filenames: string[], path = ''): Promise<Record<string, MediaItem>> {
	const { data } = await axios.post<{ conflicts: Record<string, MediaItem> }>(`${galleriesUrl}/${galleryId}/owner-upload-conflicts`, { filenames, path })
	return data.conflicts
}

async function finalizeUpload(galleryId: number, uploadId: string): Promise<{ status: 'completed' | 'skipped'; item?: MediaItem }> {
	const url = `${galleriesUrl}/${galleryId}/owner-uploads/${uploadId}/finalize`
	for (let attempt = 0; attempt < 3; attempt++) {
		try {
			return (await axios.post<{ status: 'completed' | 'skipped'; item?: MediaItem }>(url)).data
		} catch (error) {
			const response = (error as { response?: UploadBusyResponse }).response
			if (response?.status !== 423 || response.data?.code !== 'upload_busy' || attempt === 2) throw error
			const retryAfter = Number(response.headers?.['retry-after'])
			const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 250 * 2 ** attempt
			await new Promise(resolve => setTimeout(resolve, delay))
		}
	}
	throw new Error('Upload finalization failed')
}

async function resumeSession(galleryId: number, storageKey: string): Promise<OwnerUploadSession | null> {
	const uploadId = window.localStorage.getItem(storageKey)
	if (!uploadId) return null
	try {
		return (await axios.get<OwnerUploadSession>(`${galleriesUrl}/${galleryId}/owner-uploads/${uploadId}`)).data
	} catch {
		window.localStorage.removeItem(storageKey)
		return null
	}
}

async function getOrCreateSession(galleryId: number, storageKey: string, file: File, path: string, resolution: UploadResolution): Promise<OwnerUploadSession> {
	const resumed = await resumeSession(galleryId, storageKey)
	if (resumed !== null) return resumed
	const session = (await axios.post<OwnerUploadSession>(`${galleriesUrl}/${galleryId}/owner-uploads`, {
		filename: file.name,
		mimeType: file.type || 'application/octet-stream',
		size: file.size,
		path,
		...resolution,
	})).data
	window.localStorage.setItem(storageKey, session.id)
	return session
}
