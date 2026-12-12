/** Keep unchanged previews cacheable while changing their URL with the source version. */
export function versionedPreviewUrl(url: string, etag?: string): string {
	return `${url}${url.includes('?') ? '&' : '?'}v=${encodeURIComponent(etag || 'current')}`
}
