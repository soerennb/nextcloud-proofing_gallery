<script setup lang="ts">
/**
 * The Studio's large view of one photo: a dark modal with the photo fitted to the screen and the
 * neighbouring photos one arrow key away. NcModal brings focus trapping, Escape and swipe.
 */
import NcModal from '@nextcloud/vue/components/NcModal'
import { computed } from 'vue'

import { t } from '../l10n.ts'
import { ownerPreviewUrl } from '../services/galleryApi.ts'

export interface ViewerPhoto { id: number; name: string; etag?: string; video?: boolean }

const props = defineProps<{ galleryId: number; photos: ViewerPhoto[] }>()
const index = defineModel<number | null>('index', { required: true })
const photo = computed(() => index.value === null ? null : props.photos[index.value] ?? null)
const position = computed(() => index.value === null ? '' : t('proofing_gallery', '{current} of {total}', { current: index.value + 1, total: props.photos.length }))

function step(delta: number) {
	if (index.value === null) return
	index.value = Math.max(0, Math.min(props.photos.length - 1, index.value + delta))
}
</script>

<template>
	<NcModal v-if="photo"
		size="full"
		:name="photo.name"
		:has-previous="index! > 0"
		:has-next="index! < photos.length - 1"
		@previous="step(-1)"
		@next="step(1)"
		@close="index = null">
		<figure class="owner-photo-viewer">
			<img v-if="!photo.video"
				:key="photo.id"
				:src="ownerPreviewUrl(galleryId, photo.id, 2000, 2000, 'fit', photo.etag)"
				:alt="photo.name">
			<p v-else class="owner-photo-viewer__video">
				{{ t('proofing_gallery', 'Videos play in the client gallery and in Cull photos.') }}
			</p>
			<figcaption>{{ position }}</figcaption>
		</figure>
	</NcModal>
</template>

<style scoped>
.owner-photo-viewer { display: grid; box-sizing: border-box; height: 100%; grid-template-rows: minmax(0, 1fr) auto; place-items: center; gap: 10px; margin: 0; padding: 56px 64px 16px; }

.owner-photo-viewer img { display: block; max-width: 100%; max-height: 100%; object-fit: contain; }

.owner-photo-viewer figcaption { color: var(--color-text-maxcontrast); font-size: 14px; font-variant-numeric: tabular-nums; }

@media (max-width: 700px) { .owner-photo-viewer { padding: 52px 8px 12px; } }
</style>
