<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import { t } from '../l10n.ts'
import type { Gallery } from '../types.ts'
import type { GalleryPresentation } from '../domain/gallerySettings.ts'
import { ownerDesignPreviewUrl, ownerPreviewUrl } from '../services/galleryApi.ts'
import GalleryArtworkPicker from './GalleryArtworkPicker.vue'

const props = defineProps<{ gallery: Gallery; presentation: GalleryPresentation }>()
const choosing = ref(false)
const selected = ref<number | null>(null)
const fileId = computed(() => selected.value ?? props.presentation.coverFileId ?? props.gallery.mediaSummary.coverFileId)
const preview = ref('')
const failed = ref(false)
const url = computed(() => {
	if (!fileId.value) return ''
	const p = props.presentation
	return ownerDesignPreviewUrl(props.gallery.id, fileId.value, {
		watermarkText: p.watermarkText,
		watermarkTextSize: p.watermarkTextSize,
		watermarkTextPosition: p.watermarkTextPosition,
		watermarkOpacity: p.watermarkOpacity,
		watermarkImageAssetId: p.watermarkImageAssetId,
		watermarkImageScale: p.watermarkImageScale,
		watermarkImagePosition: p.watermarkImagePosition,
		watermarkImageOpacity: p.watermarkImageOpacity,
	}, 960, 640, 'fit')
})

// Avoid generating a cached server derivative for every keystroke or slider step.
watch(url, (next, _, cleanup) => {
	const timer = setTimeout(() => {
		failed.value = false
		preview.value = next
	}, 300)
	cleanup(() => clearTimeout(timer))
}, { immediate: true })
</script>

<template>
	<figure class="watermark-preview">
		<img v-if="preview && !failed"
			:key="preview"
			:src="preview"
			:alt="t('proofing_gallery', 'Watermark preview')"
			@error="failed = true">
		<p v-if="failed" role="status">
			{{ t('proofing_gallery', 'Preview unavailable') }}
		</p>
		<figcaption>
			<NcButton variant="tertiary" @click="choosing = true">
				{{ t('proofing_gallery', 'Choose preview photo') }}
			</NcButton>
			<small v-if="selected">{{ t('proofing_gallery', 'This photo is only used for the preview.') }}</small>
		</figcaption>
		<GalleryArtworkPicker :open="choosing"
			:gallery-id="gallery.id"
			:title="t('proofing_gallery', 'Choose preview photo')"
			:selected-file-id="fileId"
			:preview-url="(id, width, height) => ownerPreviewUrl(gallery.id, id, width, height)"
			@close="choosing = false"
			@select="id => { selected = id; choosing = false }" />
	</figure>
</template>

<style scoped>
.watermark-preview { display: grid; grid-template-columns: minmax(0, 1fr); gap: 6px; margin: 0; min-width: 0; }

.watermark-preview img { width: 100%; height: clamp(180px, 32vh, 360px); object-fit: contain; background: var(--color-background-dark); border-radius: var(--border-radius-large); }

.watermark-preview figcaption { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
</style>
