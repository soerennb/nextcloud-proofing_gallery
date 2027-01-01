/**
 * Opens the device's share sheet, or copies the link where there is none.
 *
 * @param title gallery title for the share sheet
 * @return whether the link was copied, so the page can say so
 */
export async function sharePublicGallery(title: string): Promise<boolean> {
	const data = { title, text: title, url: window.location.href }
	try {
		if (navigator.share) {
			await navigator.share(data)
			return false
		}
	} catch (error) {
		if (error instanceof DOMException && error.name === 'AbortError') return false
	}
	try {
		await navigator.clipboard.writeText(data.url)
		return true
	} catch { return false }
}

export function triggerPublicDownload(url: string, newTab = false): void {
	const link = document.createElement('a')
	link.href = url
	if (newTab) link.target = '_blank'
	// As a download, a failed request stays in the browser's download list instead of replacing the gallery.
	else link.download = ''
	link.rel = 'noopener'
	document.body.append(link)
	link.click()
	link.remove()
}
