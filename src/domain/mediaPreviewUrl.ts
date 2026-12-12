/**
 * Keep unchanged previews cacheable while changing their URL with the source version.
 *
 * @param url Existing preview endpoint.
 * @param etag Current source version, when available.
 */
export function versionedPreviewUrl(url: string, etag?: string): string {
	return `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(etag || 'current')}`
}

// The public preview path of one file, versioned with its source ETag.
export function publicPreviewPath(id: number, etag: string | undefined, width: number, height: number, mode: 'cover' | 'fit'): string {
	return versionedPreviewUrl(`media/${id}/preview?x=${width}&y=${height}&mode=${mode}`, etag)
}
