<script setup lang="ts">
import { t } from '../l10n.ts'

defineProps<{ uploading: boolean; percent: number; primary?: boolean }>()
const emit = defineEmits<{ files: [files: File[]] }>()

function choose(event: Event) {
	const input = event.target as HTMLInputElement
	const files = [...(input.files ?? [])]
	// Cleared right away, so the same files can be chosen again.
	input.value = ''
	if (files.length) emit('files', files)
}
</script>

<template>
	<div class="public-upload" :class="{ 'public-upload--primary': primary }">
		<label class="upload-action">
			{{ uploading ? t('proofing_gallery', 'Uploading {percent}%', { percent }) : primary ? t('proofing_gallery', 'Add photos') : t('proofing_gallery', 'Send files') }}
			<input
				id="proofing-gallery-upload"
				name="guestFiles"
				type="file"
				multiple
				accept="image/*,video/*"
				:disabled="uploading"
				@change="choose">
		</label>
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
</style>
