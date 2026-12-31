<script setup lang="ts">
import WatermarkPreview from './WatermarkPreview.vue'
import type { Gallery } from '../types.ts'
import StudioTextField from './StudioTextField.vue'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import { computed, onMounted, ref } from 'vue'

import type { GalleryPresentation } from '../domain/gallerySettings.ts'
import { fetchDesignAssets, uploadDesignAsset } from '../services/galleryApi.ts'
import type { DesignAsset } from '../services/galleryApi.ts'

/**
 * The preview watermark protects shared previews, so it sits with the other
 * access and download rules in Share instead of in the Design tab.
 */
defineProps<{ gallery: Gallery }>()
const presentation = defineModel<GalleryPresentation>({ required: true })
const assets = ref<DesignAsset[]>([])
const uploading = ref(false)
const input = ref<HTMLInputElement | null>(null)
const watermarkAssets = computed(() => assets.value.filter(asset => asset.kind === 'watermark'))
const positions = computed(() => [
	{ value: 'center', label: t('proofing_gallery', 'Center') },
	{ value: 'top-left', label: t('proofing_gallery', 'Top left') },
	{ value: 'top-right', label: t('proofing_gallery', 'Top right') },
	{ value: 'bottom-left', label: t('proofing_gallery', 'Bottom left') },
	{ value: 'bottom-right', label: t('proofing_gallery', 'Bottom right') },
])

async function upload(event: Event) {
	const target = event.target as HTMLInputElement
	const file = target.files?.[0]
	target.value = ''
	if (!file || uploading.value) return
	uploading.value = true
	try {
		const asset = await uploadDesignAsset('watermark', file)
		assets.value = [asset, ...assets.value.filter(item => item.id !== asset.id)]
		presentation.value.watermarkImageAssetId = asset.id
		showSuccess(t('proofing_gallery', 'Watermark uploaded.'))
	} catch {
		showError(t('proofing_gallery', 'The image could not be uploaded. Use a supported image up to 5 MiB.'))
	} finally {
		uploading.value = false
	}
}

onMounted(async () => {
	try { assets.value = await fetchDesignAssets() } catch { assets.value = [] }
})
</script>

<template>
	<section class="settings-section watermark-settings">
		<div class="section-heading">
			<h2>{{ t('proofing_gallery', 'Preview watermark') }}</h2>
			<p>{{ t('proofing_gallery', 'Marks previews in every client link; original downloads stay clean.') }}</p>
		</div>
		<StudioTextField v-model="presentation.watermarkText"
			name="watermarkText"
			:label="t('proofing_gallery', 'Watermark text')" />
		<WatermarkPreview v-if="presentation.watermarkText.trim() || presentation.watermarkImageAssetId"
			:gallery="gallery"
			:presentation="presentation" />
		<div v-if="presentation.watermarkText" class="watermark-settings__grid">
			<label class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Text position') }}</span>
				<select v-model="presentation.watermarkTextPosition" name="watermarkTextPosition">
					<option value="tile">{{ t('proofing_gallery', 'Repeated') }}</option>
					<option v-for="position in positions" :key="position.value" :value="position.value">{{ position.label }}</option>
				</select>
			</label>
			<label class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Text size') }} · {{ presentation.watermarkTextSize }} px</span>
				<input v-model.number="presentation.watermarkTextSize"
					name="watermarkTextSize"
					type="range"
					min="8"
					max="72">
			</label>
			<label class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Text opacity') }} · {{ presentation.watermarkOpacity }}%</span>
				<input v-model.number="presentation.watermarkOpacity"
					name="watermarkOpacity"
					type="range"
					min="5"
					max="100">
			</label>
		</div>
		<div class="watermark-settings__image">
			<label v-if="watermarkAssets.length" class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Saved watermark images') }}</span>
				<select v-model="presentation.watermarkImageAssetId" name="watermarkImageAssetId">
					<option :value="null">{{ t('proofing_gallery', 'No image watermark') }}</option>
					<option v-for="asset in watermarkAssets" :key="asset.id" :value="asset.id">{{ asset.name }}</option>
				</select>
			</label>
			<div class="watermark-settings__actions">
				<span>{{ presentation.watermarkImageAssetId ? t('proofing_gallery', 'Watermark image uploaded') : t('proofing_gallery', 'Optional watermark image') }}</span>
				<NcButton :disabled="uploading" @click="input?.click()">
					{{ presentation.watermarkImageAssetId ? t('proofing_gallery', 'Replace') : t('proofing_gallery', 'Upload') }}
				</NcButton>
				<NcButton v-if="presentation.watermarkImageAssetId"
					class="studio-button--danger"
					variant="tertiary"
					@click="presentation.watermarkImageAssetId = null">
					{{ t('proofing_gallery', 'Remove') }}
				</NcButton>
				<input ref="input"
					class="hidden-file-input"
					type="file"
					accept="image/png,image/jpeg,image/webp"
					@change="upload">
			</div>
		</div>
		<div v-if="presentation.watermarkImageAssetId" class="watermark-settings__grid">
			<label class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Image position') }}</span>
				<select v-model="presentation.watermarkImagePosition" name="watermarkImagePosition">
					<option v-for="position in positions" :key="position.value" :value="position.value">{{ position.label }}</option>
				</select>
			</label>
			<label class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Image size') }} · {{ presentation.watermarkImageScale }}%</span>
				<input v-model.number="presentation.watermarkImageScale"
					name="watermarkImageScale"
					type="range"
					min="5"
					max="50">
			</label>
			<label class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Image opacity') }} · {{ presentation.watermarkImageOpacity }}%</span>
				<input v-model.number="presentation.watermarkImageOpacity"
					name="watermarkImageOpacity"
					type="range"
					min="5"
					max="100">
			</label>
		</div>
	</section>
</template>

<style scoped>
.watermark-settings { display: grid; gap: 16px; }

.watermark-settings__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px 20px; }

.watermark-settings__image { display: grid; gap: 12px; }

.watermark-settings__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }

.watermark-settings__actions > span { margin-inline-end: auto; color: var(--studio-muted); }

.watermark-settings select { min-height: 40px; padding: 0 10px; border: 1px solid var(--studio-line-strong); border-radius: 10px; background: var(--studio-surface); color: var(--studio-ink); }

.watermark-settings input[type='range'] { width: 100%; accent-color: var(--studio-accent); }

.hidden-file-input { display: none; }
</style>
