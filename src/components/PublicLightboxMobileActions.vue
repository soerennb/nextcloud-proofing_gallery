<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import type { MediaItem } from '../types.ts'
defineProps<{ item: MediaItem; canDownload: boolean; collaboration: boolean; feedbackOpen: boolean; hasMetadata: boolean; metadataOpen: boolean; compared: boolean; downloadUrl(item: MediaItem): string }>()
const emit = defineEmits<{ feedback: []; info: []; compare: [] }>()
</script>

<template>
	<nav class="lightbox-mobile-actions" :aria-label="t('proofing_gallery', 'Photo actions')">
		<a v-if="canDownload" :href="downloadUrl(item)"><span aria-hidden="true">↓</span>{{ t('proofing_gallery', 'Download') }}</a>
		<button v-if="collaboration"
			type="button"
			:aria-expanded="feedbackOpen"
			@click="emit('feedback')">
			<span aria-hidden="true">◌</span>{{ t('proofing_gallery', 'Feedback') }}
		</button>
		<button v-if="hasMetadata"
			type="button"
			:aria-expanded="metadataOpen"
			@click="emit('info')">
			<span aria-hidden="true">ⓘ</span>{{ t('proofing_gallery', 'Info') }}
		</button>
		<button type="button" :aria-pressed="compared" @click="emit('compare')">
			<span aria-hidden="true">A/B</span>{{ t('proofing_gallery', 'Compare') }}
		</button>
	</nav>
</template>

<style scoped>
.lightbox-mobile-actions { display: none; }
@media (max-width: 760px) {
	.lightbox-mobile-actions { position: absolute; z-index: 8; inset: auto 0 0; display: flex; min-height: calc(60px + env(safe-area-inset-bottom)); align-items: stretch; justify-content: center; padding: 4px 6px env(safe-area-inset-bottom); border-top: 1px solid rgb(255 255 255 / 14%); background: rgb(10 12 15 / 96%); color: #fff; pointer-events: auto; }
	.lightbox-mobile-actions :is(a, button) { display: grid; min-width: 0; max-width: 112px; flex: 1; place-items: center; align-content: center; gap: 1px; padding: 2px; border: 0; border-radius: 6px; background: transparent; color: inherit; font: inherit; font-size: 10px; text-decoration: none; }
	.lightbox-mobile-actions :is(a, button):active { background: rgb(255 255 255 / 10%); }
	.lightbox-mobile-actions span { min-height: 22px; font-size: 18px; line-height: 22px; }
	:global(.lightbox-shell--chrome-hidden) .lightbox-mobile-actions { opacity: 0; transform: translateY(100%); pointer-events: none; }
}
</style>
