<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import { computed, onBeforeUnmount, ref } from 'vue'

import { missingChunkIndexes } from '../domain/collaboration.ts'

const props = defineProps<{
	token: string
	nonce: string
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
	primary?: boolean
}>()
const emit = defineEmits<{ error: [message: string]; sent: [count: number] }>()
interface UploadSession { id: string; filename?: string; chunkSize: number; uploadedChunks: number[]; status?: 'pending' | 'awaiting_review' | 'accepted' | 'rejected' }
class UploadRequestError extends Error { constructor(message: string, readonly status: number) { super(message) } }
const controller = new AbortController()
onBeforeUnmount(() => controller.abort())
const uploading = ref(false)
const progress = ref<Record<string, number>>({})
const overall = computed(() => {
	const values = Object.values(progress.value)
	return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0
})

async function uploadFiles(event: Event) {
	const input = event.target as HTMLInputElement
	const files = [...(input.files ?? [])]
	if (!props.nonce || files.length === 0) return
	uploading.value = true
	progress.value = {}
	let sent = 0
	for (const file of files) {
		try {
			await uploadFile(file)
			sent++
		} catch (exception) {
			emit('error', exception instanceof Error ? exception.message : String(exception))
		}
	}
	input.value = ''
	uploading.value = false
	if (sent > 0) emit('sent', sent)
}

async function uploadFile(file: File) {
	const storageKey = `proofing-gallery-upload:${props.token}:${file.name}:${file.size}:${file.lastModified}`
	let uploadId = localStorage.getItem(storageKey)
	let chunkSize = 5 * 1024 * 1024
	let uploadedChunks: number[] = []
	if (uploadId) {
		let status: UploadSession | null
		try { status = await requestJson<UploadSession>(`uploads/${uploadId}`, 'GET') } catch (error) {
			if (!(error instanceof UploadRequestError) || error.status !== 404) throw error
			localStorage.removeItem(storageKey)
			uploadId = null
			status = null
		}
		if (status?.status === 'pending') {
			chunkSize = status.chunkSize
			uploadedChunks = status.uploadedChunks
		} else if (status) {
			// Keep the durable receipt so selecting this file again cannot duplicate it.
			progress.value[file.name] = 100
			return
		}
	}
	if (!uploadId) {
		const initiated = await requestJson<UploadSession>('uploads', 'POST', {
			filename: file.name,
			mimeType: file.type || 'application/octet-stream',
			size: file.size,
		})
		uploadId = initiated.id
		chunkSize = initiated.chunkSize
		localStorage.setItem(storageKey, uploadId)
	}
	const totalChunks = Math.ceil(file.size / chunkSize)
	for (const index of missingChunkIndexes(file.size, chunkSize, uploadedChunks)) {
		const response = await props.request(`uploads/${uploadId}/chunks/${index}`, {
			signal: controller.signal,
			method: 'PUT',
			headers: { 'Content-Type': 'application/octet-stream' },
			body: file.slice(index * chunkSize, Math.min(file.size, (index + 1) * chunkSize)),
		})
		if (!response.ok) throw new Error(t('proofing_gallery', 'A file chunk could not be uploaded.'))
		progress.value[file.name] = Math.round(((index + 1) / totalChunks) * 100)
	}
	await requestJson<{ id: string; filename: string; status: string }>(`uploads/${uploadId}/finalize`, 'POST')
	progress.value[file.name] = 100
}

async function requestJson<T>(path: string, method: 'GET' | 'POST', body?: unknown): Promise<T> {
	const response = await props.request(path, {
		signal: controller.signal,
		method,
		headers: { 'Content-Type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body),
	})
	const payload = await response.json() as T & { message?: string }
	if (!response.ok) throw new UploadRequestError(payload.message || t('proofing_gallery', 'Upload failed'), response.status)
	return payload
}

</script>

<template>
	<div class="public-upload" :class="{ 'public-upload--primary': primary }">
		<label class="upload-action">
			<template v-if="uploading && primary">{{ t('proofing_gallery', 'Uploading {percent}%', { percent: overall }) }}</template>
			<template v-else>{{ uploading ? t('proofing_gallery', 'Uploading…') : primary ? t('proofing_gallery', 'Choose photos') : t('proofing_gallery', 'Send files') }}</template>
			<input
				id="proofing-gallery-upload"
				name="guestFiles"
				type="file"
				multiple
				accept="image/*,video/*"
				:disabled="uploading"
				@change="uploadFiles">
		</label>
		<ul v-if="!primary && Object.keys(progress).length" class="upload-progress">
			<li v-for="(value, filename) in progress" :key="filename">
				<span>{{ filename }}</span>
				<progress :value="value" max="100">
					{{ value }}%
				</progress>
			</li>
		</ul>
	</div>
</template>

<style scoped>
.public-upload {
	display: grid;
	gap: 8px;
}

.upload-action {
	display: inline-grid;
	min-height: 38px;
	place-items: center;
	padding: 7px 13px;
	border: 0;
	border-radius: 11px;
	background: var(--gallery-surface-raised);
	color: var(--gallery-text);
	font-size: 14px;
	font-weight: 600;
	cursor: pointer;
}

.upload-action input {
	position: absolute;
	width: 1px;
	height: 1px;
	clip-path: inset(50%);
}

.public-upload--primary { position: relative; }

.public-upload--primary .upload-action {
	min-height: 44px;
	padding: 0 18px;
	border-radius: 999px;
	background: var(--gallery-accent);
	color: var(--proofing-public-accent-contrast, #fff);
	font-size: 15px;
	font-weight: 700;
}

.public-upload--primary .upload-action:focus-within { outline: 2px solid var(--gallery-accent); outline-offset: 3px; }

.upload-progress {
	display: grid;
	gap: 8px;
	margin: 0;
	padding: 8px;
	border-radius: 12px;
	background: var(--gallery-surface-raised);
	list-style: none;
}

.upload-progress li {
	display: grid;
	grid-template-columns: minmax(0, 1fr) minmax(120px, 30%);
	align-items: center;
	gap: 12px;
	font-size: 12px;
}

.upload-progress progress {
	width: 100%;
	accent-color: var(--gallery-accent);
}
</style>
