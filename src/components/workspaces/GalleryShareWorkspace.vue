<script setup lang="ts">
import { t } from '../../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import EmailOutlineIcon from 'vue-material-design-icons/EmailOutline.vue'

import type { GallerySettings } from '../../domain/gallerySettings.ts'
import type { GalleryReviewArea, GalleryWorkspace } from '../../domain/gallerySettingsOptions.ts'
import type { EventSetup } from '../../services/eventApi.ts'
import type { Gallery } from '../../types.ts'
import DownloadPolicyFields from '../DownloadPolicyFields.vue'
import GalleryWatermarkSettings from '../GalleryWatermarkSettings.vue'
import PublicLinkManager from '../PublicLinkManager.vue'
import EventDeliveryWorkspace from '../EventDeliveryWorkspace.vue'
import KioskStatusPanel from '../KioskStatusPanel.vue'
import LivePushPanel from '../LivePushPanel.vue'

const props = defineProps<{ gallery: Gallery; canPublish: boolean; focusedLinkId?: number | null; saveGallerySettings?: () => Promise<boolean> }>()
const emit = defineEmits<{ 'open-sharing': []; updated: [gallery: Gallery]; 'event-setup-updated': [setup: EventSetup]; navigate: [workspace: GalleryWorkspace, linkId?: number, area?: GalleryReviewArea] }>()
const settings = defineModel<GallerySettings>('settings', { required: true })
</script>

<template>
	<div class="share-stack" :class="{ 'share-stack--event': gallery.deliveryMode === 'event' }">
		<EventDeliveryWorkspace v-if="gallery.deliveryMode === 'event'"
			v-model:settings="settings"
			:gallery="gallery"
			:save-gallery-settings="props.saveGallerySettings"
			@updated="emit('updated', $event)"
			@setup-updated="emit('event-setup-updated', $event)" />
		<template v-else-if="gallery.photoBooth">
			<KioskStatusPanel :gallery-id="gallery.id" />
			<LivePushPanel v-if="gallery.permissions.role === 'owner' && gallery.sourceType === 'folder'" :gallery-id="gallery.id" />
		</template>
		<section v-if="gallery.deliveryMode !== 'event'" class="settings-section deliver-workspace">
			<div class="section-heading share-heading">
				<div>
					<h2 id="client-links-title">
						{{ t('proofing_gallery', 'Client links') }}
					</h2>
					<p>{{ gallery.shareToken ? t('proofing_gallery', 'Manage who can open this gallery and what each link allows.') : t('proofing_gallery', 'Publish the gallery when it is ready for clients.') }}</p>
				</div>
				<NcButton v-if="gallery.shareToken" variant="tertiary" @click="emit('open-sharing')">
					<template #icon>
						<EmailOutlineIcon :size="20" />
					</template>
					{{ t('proofing_gallery', 'Invite clients') }}
				</NcButton>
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
			</div>
		</section>
		<GalleryWatermarkSettings v-if="!gallery.photoBooth"
			:key="gallery.id"
			v-model="settings.presentation"
			:gallery="gallery" />
	</div>
</template>

<style scoped>
.share-stack { display: grid; gap: 16px; }

.share-stack > * { max-width: none; }

.share-stack--event { max-width: none; }

.share-heading { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: 12px 24px; }
</style>
