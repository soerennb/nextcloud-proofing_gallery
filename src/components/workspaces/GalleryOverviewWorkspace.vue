<script setup lang="ts">
import { t } from '../../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'

import GalleryActivity from '../GalleryActivity.vue'
import GalleryCompletionCard from '../GalleryCompletionCard.vue'
import GalleryStatusPanel from '../GalleryStatusPanel.vue'
import { galleryMediaCountLabel } from '../../domain/galleryMediaCounts.ts'
import type { GallerySettings } from '../../domain/gallerySettings.ts'
import { galleryReviewRelevant } from '../../domain/gallerySettingsOptions.ts'
import type { GalleryWorkspace } from '../../domain/gallerySettingsOptions.ts'
import { ownerPreviewUrl } from '../../services/galleryApi.ts'
import type { Gallery, MediaItem } from '../../types.ts'
import { formatDateTime } from '../../domain/dateFormat.ts'

const props = defineProps<{ gallery: Gallery; publishReady: boolean; settings: GallerySettings; previewMedia: MediaItem[]; rebinding: boolean }>()
const emit = defineEmits<{ 'choose-source': []; complete: []; navigate: [workspace: GalleryWorkspace] }>()

function previewUrl(fileId: number): string {
	return ownerPreviewUrl(props.gallery.id, fileId, 260, 180)
}
</script>

<template>
	<GalleryStatusPanel :gallery="gallery" :publish-ready="publishReady" @navigate="emit('navigate', $event)" />
	<section class="settings-section">
		<div class="section-heading">
			<h2>{{ t('proofing_gallery', 'Gallery details') }}</h2><p>{{ t('proofing_gallery', 'What the gallery contains and where it comes from.') }}</p>
		</div>
		<dl class="gallery-facts">
			<div v-if="gallery.source.type === 'folder'">
				<dt>{{ t('proofing_gallery', 'Source folder') }}</dt><dd>
					<span :class="{ 'source-missing': gallery.source.state === 'missing' }">{{ gallery.source.state === 'missing' ? t('proofing_gallery', 'Folder unavailable') : gallery.source.displayPath ?? t('proofing_gallery', 'Folder of {owner}', { owner: gallery.ownerUid }) }}</span><NcButton v-if="gallery.permissions.role === 'owner'"
						variant="tertiary"
						:disabled="rebinding"
						@click="emit('choose-source')">
						{{ gallery.source.state === 'missing' ? t('proofing_gallery', 'Choose another folder') : t('proofing_gallery', 'Change') }}
					</NcButton>
				</dd>
			</div>
			<div v-else>
				<dt>{{ t('proofing_gallery', 'Collection') }}</dt><dd>
					<span :class="{ 'source-missing': gallery.source.state === 'degraded' }">{{ gallery.source.state === 'degraded' ? t('proofing_gallery', '{count} unavailable', { count: gallery.source.unavailableCount }) : t('proofing_gallery', 'All source files available') }}</span><NcButton v-if="gallery.permissions.role === 'owner'" variant="tertiary" @click="emit('navigate', 'photos')">
						{{ t('proofing_gallery', 'Manage content') }}
					</NcButton>
				</dd>
			</div>
			<div><dt>{{ t('proofing_gallery', 'Gallery content') }}</dt><dd>{{ galleryMediaCountLabel(gallery.mediaSummary) }}</dd></div>
			<div><dt>{{ t('proofing_gallery', 'Last changed') }}</dt><dd>{{ formatDateTime(gallery.updatedAt) }}</dd></div>
		</dl>
		<div v-if="previewMedia.length" class="contact-strip" :aria-label="t('proofing_gallery', 'Gallery preview')">
			<img v-for="item in previewMedia"
				:key="item.id"
				:src="previewUrl(item.id)"
				:alt="item.name">
		</div>
	</section>
	<!-- Without a review workspace, completion lives here so lifecycle rules can still start. -->
	<GalleryCompletionCard v-if="!galleryReviewRelevant(gallery)"
		:gallery="gallery"
		:settings="settings"
		@complete="emit('complete')" />
	<section class="settings-section overview-activity">
		<GalleryActivity :gallery-id="gallery.id" mode="activity" />
	</section>
</template>
