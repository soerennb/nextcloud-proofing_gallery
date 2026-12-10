import { t } from '@nextcloud/l10n'
import type { Ref } from 'vue'
import { ref } from 'vue'

import { downloadQuery } from '../domain/publicDownloadOptions.ts'
import type { PublicDownloadPreset } from '../domain/publicDownloadOptions.ts'
import type { MediaItem } from '../publicTypes.ts'

type GalleryDownloadStatus = { available: boolean, reason: 'empty' | 'too_many_files' | 'too_large' | 'index_incomplete' | null, fileCount: number, totalBytes: number, maxFiles: number, maxBytes: number }

// Download URLs, the chosen size and watermark, and the whole-gallery download with its availability check.
export function usePublicDownloads(options: { endpoint(path: string): string, selectedIds: Ref<number[]>, closePanel(): void }) {
	const busy = ref(false)
	const error = ref('')
	const preset = ref<PublicDownloadPreset>('original')
	const watermark = ref(false)

	const downloadUrl = (item: MediaItem) => options.endpoint(`media/${item.id}/download?${downloadQuery(preset.value, watermark.value)}`)
	const selectionUrl = (kind: 'download/selection' | 'contact-sheet') => options.endpoint(`${kind}?${downloadQuery(kind === 'download/selection' ? preset.value : 'original', kind === 'download/selection' && watermark.value, options.selectedIds.value)}`)

	async function startDownload(url: string, newTab = false) {
		const { triggerPublicDownload } = await import('../domain/publicGalleryActions.ts')
		triggerPublicDownload(url, newTab)
		options.closePanel()
	}

	async function downloadEntireGallery() {
		options.closePanel()
		error.value = ''
		busy.value = true
		try {
			const response = await fetch(options.endpoint('download/gallery/status'), { headers: { Accept: 'application/json' } })
			if (!response.ok) throw new Error()
			const status = await response.json() as GalleryDownloadStatus
			if (!status.available) {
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

	return { busy, error, preset, watermark, downloadUrl, selectionUrl, startDownload, downloadEntireGallery }
}
