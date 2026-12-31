import type { IndexedMediaItem, IndexedMediaPage, MediaCull } from '../types.ts'
import { fetchIndexedMedia, fetchMediaCulling } from './galleryApi.ts'
import type { CullingFilters } from './galleryApi.ts'
import type { GallerySettings } from '../domain/gallerySettings.ts'

export function cancelledRequest(error: unknown): boolean {
	return (error instanceof DOMException && error.name === 'AbortError') || (error as { code?: string }).code === 'ERR_CANCELED'
}

export async function fetchCullingPage(galleryId: number, cursor: string | null, signal: AbortSignal, sortBy: Exclude<GallerySettings['navigation']['sortBy'], 'collection'>, direction: 'asc' | 'desc', filters: CullingFilters = {}) {
	try { return { page: await fetchIndexedMedia(galleryId, 200, cursor, '', signal, sortBy, direction, filters), reset: false } } catch (error) {
		if (!cursor || (error as { response?: { status?: number } }).response?.status !== 422) throw error
		return { page: await fetchIndexedMedia(galleryId, 200, null, '', signal, sortBy, direction, filters), reset: true }
	}
}

// A new sort revision invalidates every cursor. Keep the range and include
// photos that moved across its boundary while the index was being built.
export async function restoreCullingRange(page: IndexedMediaPage, loaded: number, keep: Array<number | null>, next: (cursor: string) => Promise<IndexedMediaPage>) {
	const batch = [...page.items]
	const retained = new Set(keep.filter(id => id !== null))
	for (const item of batch) retained.delete(item.id)
	while (page.nextCursor && (batch.length < loaded || retained.size > 0)) {
		page = await next(page.nextCursor)
		batch.push(...page.items)
		for (const item of page.items) retained.delete(item.id)
	}
	return { page, batch }
}

export async function loadMissingStates(galleryId: number, batch: IndexedMediaItem[], previous: IndexedMediaItem[], signal: AbortSignal) {
	const existing = new Set(previous.map(item => item.id))
	const missing = batch.filter(item => !existing.has(item.id)).map(item => item.id)
	const culls: MediaCull[] = []
	for (let offset = 0; offset < missing.length; offset += 200) {
		signal.throwIfAborted()
		culls.push(...await fetchMediaCulling(galleryId, missing.slice(offset, offset + 200)))
	}
	return culls
}
