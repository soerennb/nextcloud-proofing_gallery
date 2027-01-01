import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue'
import { missingChunkIndexes } from '../domain/collaboration.ts'
import { readBrowserStorage, safelyStore } from '../domain/publicGalleryPreferences.ts'
import { formatFileSize } from '../domain/publicGalleryMedia.ts'
import { t } from '../l10n.ts'

interface UploadSession { id: string; chunkSize: number; uploadedChunks: number[]; status?: 'pending' | 'awaiting_review' | 'accepted' | 'rejected' }
type Outcome = 'sent' | 'known' | 'declined'
interface UploadFailure { file: File; message: string; retry: boolean }

class UploadError extends Error {

	constructor(message: string, readonly status: number, readonly retry: boolean) { super(message) }

}

const sentCountKey = (token: string) => `proofing-gallery-uploads-sent:${token}`

/**
 * How many files this browser has sent to the gallery, also after a reload.
 *
 * @param token public share token
 */
export function guestUploadCount(token: string): number {
	return Number(readBrowserStorage('local', sentCountKey(token))) || 0
}

function uploadError(status: number, code?: string, limit?: number): UploadError {
	if (code === 'upload_type') return new UploadError(t('proofing_gallery', 'This file type is not accepted. Please send photos or videos.'), status, false)
	if (code === 'upload_size') return new UploadError(limit ? t('proofing_gallery', 'The file is empty or larger than {limit}.', { limit: formatFileSize(limit) }) : t('proofing_gallery', 'The file is too large.'), status, false)
	if (code === 'upload_queue_full') return new UploadError(t('proofing_gallery', 'Many photos are still waiting for the photographer. Please try again later.'), status, true)
	if (status === 403) return new UploadError(t('proofing_gallery', 'The photographer no longer accepts photos here.'), status, false)
	if (status === 429) return new UploadError(t('proofing_gallery', 'Too many requests from your network. Wait a minute, then try again.'), status, true)
	return new UploadError(t('proofing_gallery', 'The connection was interrupted.'), status, status === 0 || status >= 500 || status === 423)
}

// Sends guest files one after another in resumable chunks. Files that did not arrive stay in the
// list with their reason, so the guest can send exactly those again.
export function useGuestUploads(options: {
	token: string
	nonce(): string
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
}) {
	const controller = new AbortController()
	const uploading = ref(false)
	const failures = shallowRef<UploadFailure[]>([])
	const declined = ref(0)
	const known = ref(0)
	const sentCount = ref(guestUploadCount(options.token))
	const total = ref(0)
	const finished = ref(0)
	const totalBytes = ref(0)
	const doneBytes = ref(0)
	const percent = computed(() => totalBytes.value ? Math.min(100, Math.floor(doneBytes.value / totalBytes.value * 100)) : 0)
	const retryable = computed(() => failures.value.filter(failure => failure.retry).map(failure => failure.file))

	async function requestJson<T>(path: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
		const response = await send(path, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
		const payload = await response.json().catch(() => ({})) as T & { code?: string; limit?: number }
		if (!response.ok) throw uploadError(response.status, payload.code, payload.limit)
		return payload
	}

	async function send(path: string, init: RequestInit): Promise<Response> {
		try {
			return await options.request(path, { signal: controller.signal, ...init })
		} catch {
			throw uploadError(0)
		}
	}

	async function uploadFile(file: File): Promise<Outcome> {
		const storageKey = `proofing-gallery-upload:${options.token}:${file.name}:${file.size}:${file.lastModified}`
		let uploadId = readBrowserStorage('local', storageKey)
		let chunkSize = 5 * 1024 * 1024
		let uploadedChunks: number[] = []
		if (uploadId) {
			let status: UploadSession | null = null
			try { status = await requestJson<UploadSession>(`uploads/${uploadId}`, 'GET') } catch (error) {
				if (!(error instanceof UploadError) || error.status !== 404) throw error
				safelyStore(() => localStorage.removeItem(storageKey))
				uploadId = null
			}
			if (status?.status === 'pending') {
				chunkSize = status.chunkSize
				uploadedChunks = status.uploadedChunks
			} else if (status) {
				// Keep the durable receipt so selecting this file again cannot duplicate it.
				return status.status === 'rejected' ? 'declined' : 'known'
			}
		}
		if (!uploadId) {
			const initiated = await requestJson<UploadSession>('uploads', 'POST', { filename: file.name, mimeType: file.type || 'application/octet-stream', size: file.size })
			const { id } = initiated
			uploadId = id
			chunkSize = initiated.chunkSize
			safelyStore(() => localStorage.setItem(storageKey, id))
		}
		const missing = missingChunkIndexes(file.size, chunkSize, uploadedChunks)
		const size = (index: number) => Math.min(file.size, (index + 1) * chunkSize) - index * chunkSize
		doneBytes.value += file.size - missing.reduce((sum, index) => sum + size(index), 0)
		for (const index of missing) {
			const response = await send(`uploads/${uploadId}/chunks/${index}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/octet-stream' },
				body: file.slice(index * chunkSize, index * chunkSize + size(index)),
			})
			if (!response.ok) throw uploadError(response.status)
			doneBytes.value += size(index)
		}
		await requestJson(`uploads/${uploadId}/finalize`, 'POST')
		return 'sent'
	}

	async function upload(files: File[]) {
		if (uploading.value || !options.nonce() || files.length === 0) return
		uploading.value = true
		failures.value = []
		declined.value = 0
		known.value = 0
		finished.value = 0
		total.value = files.length
		doneBytes.value = 0
		totalBytes.value = files.reduce((sum, file) => sum + file.size, 0)
		for (const [index, file] of files.entries()) {
			if (controller.signal.aborted) break
			const before = files.slice(0, index).reduce((sum, value) => sum + value.size, 0)
			doneBytes.value = before
			try {
				const outcome = await uploadFile(file)
				if (outcome === 'declined') declined.value++
				else if (outcome === 'known') known.value++
				else {
					sentCount.value++
					safelyStore(() => localStorage.setItem(sentCountKey(options.token), String(sentCount.value)))
				}
			} catch (error) {
				const failure = error instanceof UploadError ? error : uploadError(0)
				failures.value = [...failures.value, { file, message: failure.message, retry: failure.retry }]
			}
			finished.value++
			doneBytes.value = before + file.size
		}
		uploading.value = false
	}

	function retry() { return upload(retryable.value) }
	// A dropped connection is the usual reason; when it returns, the missing files follow on their own.
	function online() { if (retryable.value.length) void retry() }
	function beforeUnload(event: BeforeUnloadEvent) { if (uploading.value) event.preventDefault() }
	onMounted(() => { window.addEventListener('online', online); window.addEventListener('beforeunload', beforeUnload) })
	onBeforeUnmount(() => { controller.abort(); window.removeEventListener('online', online); window.removeEventListener('beforeunload', beforeUnload) })

	return { uploading, failures, retryable, declined, known, sentCount, total, finished, percent, upload, retry }
}
