<script setup lang="ts">
import { formatDate, formatDateTime } from '../../domain/dateFormat.ts'
import { t } from '@nextcloud/l10n'

import type { GallerySettings } from '../../domain/gallerySettings.ts'
import type { Gallery } from '../../types.ts'
import GalleryLifecycleSettings from '../GalleryLifecycleSettings.vue'
import LivePushPanel from '../LivePushPanel.vue'

defineProps<{ gallery: Gallery }>()
const settings = defineModel<GallerySettings>('settings', { required: true })
</script>

<template>
	<section class="settings-section">
		<div class="section-heading">
			<h2>{{ t('proofing_gallery', 'Automation') }}</h2><p>{{ t('proofing_gallery', 'Control what happens after delivery and how new files reach the gallery.') }}</p>
		</div>
		<p v-if="gallery.lifecycleRevokeAt && gallery.revokedAt === null">
			<!-- A fixed date is a calendar day; showing its UTC end-of-day timestamp would move it to the next day east of UTC. -->
			{{ settings.lifecycle.trigger === 'fixed_date' && settings.lifecycle.revokeAt
				? t('proofing_gallery', 'Scheduled link revocation: end of {date}', { date: formatDate(settings.lifecycle.revokeAt) })
				: t('proofing_gallery', 'Scheduled link revocation: {date}', { date: formatDateTime(gallery.lifecycleRevokeAt) }) }}
		</p>
		<p v-if="gallery.lifecycleArchiveAt && gallery.status !== 'archived'">
			{{ t('proofing_gallery', 'Scheduled archive: {date}', { date: formatDateTime(gallery.lifecycleArchiveAt) }) }}
		</p>
		<p v-if="settings.lifecycle.enabled && settings.lifecycle.trigger === 'after_completion' && !gallery.completedAt">
			{{ t('proofing_gallery', 'The link and archive dates will be calculated when the gallery is completed.') }}
		</p>
		<GalleryLifecycleSettings v-model="settings.lifecycle" :source-type="gallery.sourceType" :retention-available="gallery.retention.available" />
		<LivePushPanel v-if="gallery.permissions.role === 'owner' && gallery.sourceType === 'folder'" :gallery-id="gallery.id" />
	</section>
</template>
