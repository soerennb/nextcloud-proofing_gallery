import { t } from '../l10n.ts'
import type { Ref } from 'vue'
import { computed, ref } from 'vue'

import { downloadQuery } from '../domain/publicDownloadOptions.ts'
import type { PublicDownloadPreset } from '../domain/publicDownloadOptions.ts'
import type { MediaItem } from '../publicTypes.ts'

type GalleryDownloadStatus = { available: boolean, busy?: boolean, reason: 'empty' | 'too_many_files' | 'too_large' | 'index_incomplete' | null, fileCount: number, totalBytes: number, maxFiles: number, maxBytes: number }

// Download URLs, the chosen size and watermark, and the whole-gallery download with its availability check.
export function usePublicDownloads(options: { endpoint(path: string): string, selectedIds: Ref<number[]>, choosePhotos?(): void, closePanel(): void }) {
	const busy = ref(false)
	const error = ref('')
	const failure = ref<'selection' | 'gallery' | 'limit'>('selection')
	const errorButtons = computed(() => [
		{ text: t('proofing_gallery', 'OK'), role: 'cancel' },
		...(failure.value === 'limit' && options.choosePhotos ? [{ text: t('proofing_gallery', 'Choose fewer photos'), role: 'choose' }] : []),
		...(failure.value !== 'selection' ? [{ text: t('proofing_gallery', 'Check again'), role: 'retry' }] : []),
	])
	function dismissError(event: CustomEvent<{ role?: string }>) {
		error.value = ''
		if (event.detail.role === 'retry') void downloadEntireGallery()
		if (event.detail.role === 'choose') options.choosePhotos?.()
	}
	// Phones get a size that fits the phone first; originals stay one choice away.
	const preset = ref<PublicDownloadPreset>(typeof window !== 'undefined' && window.matchMedia?.('(max-width: 600px)').matches ? 'web-2048' : 'original')
	const gallerySummary = ref<{ fileCount: number, totalBytes: number } | null>(null)
	const watermark = ref(false)

	const downloadUrl = (item: MediaItem) => options.endpoint(`media/${item.id}/download?${downloadQuery(preset.value, watermark.value)}`)
	const selectionUrl = (kind: 'download/selection' | 'contact-sheet', ids = options.selectedIds.value) => options.endpoint(`${kind}?${downloadQuery(kind === 'download/selection' ? preset.value : 'original', kind === 'download/selection' && watermark.value, ids)}`)

	async function startDownload(url: string, newTab = false) {
		const { triggerPublicDownload } = await import('../domain/publicGalleryActions.ts')
		options.closePanel()
		if (navigator.onLine === false) {
			error.value = t('proofing_gallery', 'You are offline. Connect to the internet, then download again.')
			return
		}
		triggerPublicDownload(url, newTab)
	}

	const archivesBusyMessage = () => t('proofing_gallery', 'Several downloads of this gallery are running right now. Try again in a minute.')

	/**
	 * ZIP downloads are limited per gallery; ask first, so the visitor never lands on an error page.
	 *
	 * @param url The ZIP download to start.
	 * @param count Number of photos in it.
	 */
	async function downloadSelection(url: string, count = options.selectedIds.value.length) {
		failure.value = 'selection'
		error.value = ''
		try {
			const response = await fetch(options.endpoint('download/slots'), { headers: { Accept: 'application/json' } })
			const slots = response.ok ? await response.json() as { busy: boolean; maxFiles?: number } : { busy: false }
			if (slots.maxFiles && count > slots.maxFiles) {
				options.closePanel()
				error.value = t('proofing_gallery', 'At most {limit} photos fit into one download. Please choose fewer photos.', { limit: slots.maxFiles })
				return
			}
			if (slots.busy) {
				options.closePanel()
				error.value = archivesBusyMessage()
				return
			}
		} catch {
			// The download itself reports problems; a failed check must not block it.
		}
		await startDownload(url)
	}

	/** Reads the whole gallery's size, so the download sheet can say what the visitor is about to fetch. */
	async function loadGallerySummary() {
		if (gallerySummary.value) return
		try {
			const response = await fetch(options.endpoint('download/gallery/status'), { headers: { Accept: 'application/json' } })
			const status = response.ok ? await response.json() as GalleryDownloadStatus : null
			if (status?.available) gallerySummary.value = { fileCount: status.fileCount, totalBytes: status.totalBytes }
		} catch {
			// The sheet works without the size.
		}
	}

	async function downloadEntireGallery() {
		if (busy.value) return
		failure.value = 'gallery'
		options.closePanel()
		error.value = ''
		busy.value = true
		try {
			const response = await fetch(options.endpoint('download/gallery/status'), { headers: { Accept: 'application/json' } })
			if (!response.ok) throw new Error()
			const status = await response.json() as GalleryDownloadStatus
			if (status.available && status.busy) {
				error.value = archivesBusyMessage()
				return
			}
			if (!status.available) {
				if (status.reason === 'too_many_files' || status.reason === 'too_large') failure.value = 'limit'
				error.value = status.reason === 'too_many_files'
					? t('proofing_gallery', 'This gallery contains more than {limit} downloadable files.', { limit: status.maxFiles })
					: status.reason === 'too_large'
						? t('proofing_gallery', 'This gallery is larger than the configured download limit.')
						: status.reason === 'index_incomplete'
							? t('proofing_gallery', 'This gallery is still being prepared. Try the download again later.')
							: t('proofing_gallery', 'This gallery does not contain downloadable files.')
				return
			}
			await startDownload(options.endpoint('download/gallery'))
		} catch {
			error.value = t('proofing_gallery', 'The gallery download could not be prepared.')
		} finally {
			busy.value = false
		}
	}

	return { busy, error, errorButtons, dismissError, preset, watermark, gallerySummary, loadGallerySummary, downloadUrl, selectionUrl, startDownload, downloadSelection, downloadEntireGallery }
}
