<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'

import type { GallerySettings } from '../../domain/gallerySettings.ts'
import type { GalleryReviewArea, GalleryWorkspace } from '../../domain/gallerySettingsOptions.ts'
import type { EventSetup } from '../../services/eventApi.ts'
import type { Gallery } from '../../types.ts'
import DownloadPolicyFields from '../DownloadPolicyFields.vue'
import PublicLinkManager from '../PublicLinkManager.vue'
import EventDeliveryWorkspace from '../EventDeliveryWorkspace.vue'

const props = defineProps<{ gallery: Gallery; canPublish: boolean; focusedLinkId?: number | null; saveGallerySettings?: () => Promise<boolean> }>()
const emit = defineEmits<{ 'open-sharing': []; updated: [gallery: Gallery]; 'event-setup-updated': [setup: EventSetup]; navigate: [workspace: GalleryWorkspace, linkId?: number, area?: GalleryReviewArea] }>()
const settings = defineModel<GallerySettings>('settings', { required: true })
</script>

<template>
	<EventDeliveryWorkspace v-if="gallery.deliveryMode === 'event'"
		v-model:settings="settings"
		:gallery="gallery"
		:save-gallery-settings="props.saveGallerySettings"
		@updated="emit('updated', $event)"
		@setup-updated="emit('event-setup-updated', $event)" />
	<section v-else class="settings-section deliver-workspace">
		<div class="section-heading">
			<h2 id="client-links-title">
				{{ t('proofing_gallery', 'Client links') }}
			</h2>
			<p>{{ gallery.shareToken ? t('proofing_gallery', 'Manage who can open this gallery and what each link allows.') : t('proofing_gallery', 'Publish the gallery when it is ready for clients.') }}</p>
		</div>
		<NcButton v-if="!gallery.shareToken && canPublish" variant="primary" @click="emit('open-sharing')">
			{{ t('proofing_gallery', 'Publish gallery') }}
		</NcButton>
		<PublicLinkManager v-if="gallery.shareToken"
			:gallery="gallery"
			:settings="settings"
			:focused-link-id="focusedLinkId"
			:save-gallery-settings="props.saveGallerySettings"
			@gallery-updated="emit('updated', $event)"
			@navigate="(workspace, linkId, area) => emit('navigate', workspace, linkId, area)" />
		<div class="settings-subsection">
			<DownloadPolicyFields v-model:delivery="settings.delivery" />
			<h3>{{ t('proofing_gallery', 'Gallery navigation') }}</h3>
			<div class="option-grid">
				<label class="select-field"><span>{{ t('proofing_gallery', 'Group media') }}</span><select v-model="settings.navigation.groupBy" name="groupBy"><option value="none">{{ t('proofing_gallery', 'No grouping') }}</option><option value="type">{{ t('proofing_gallery', 'By file type') }}</option><option value="folder">{{ t('proofing_gallery', 'By folder') }}</option></select></label>
				<label v-if="gallery.sourceType === 'folder' && settings.navigation.groupBy === 'folder'" class="select-field"><span>{{ t('proofing_gallery', 'Folder grouping depth') }}</span><select v-model.number="settings.navigation.groupDepth" name="groupDepth"><option v-for="depth in 8" :key="depth" :value="depth">{{ depth }}</option></select></label>
			</div>
			<NcCheckboxRadioSwitch v-if="gallery.sourceType === 'folder'" v-model="settings.navigation.folders" type="switch">
				{{ t('proofing_gallery', 'Let clients browse subfolders') }}
			</NcCheckboxRadioSwitch>
			<NcCheckboxRadioSwitch v-if="gallery.sourceType === 'folder'" v-model="settings.navigation.recursive" type="switch">
				{{ t('proofing_gallery', 'Show media from every subfolder in one continuous gallery') }}
			</NcCheckboxRadioSwitch>
		</div>
	</section>
</template>
