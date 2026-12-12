/**
 * Keep unchanged previews cacheable while changing their URL with the source version.
 *
 * @param url Existing preview endpoint.
 * @param etag Current source version, when available.
 */
export function versionedPreviewUrl(url: string, etag?: string): string {
	return `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(etag || 'current')}`
}
