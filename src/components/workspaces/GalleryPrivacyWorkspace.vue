<script setup lang="ts">
import { t } from '@nextcloud/l10n'

import type { Gallery } from '../../types.ts'
import GalleryPrivacyPanel from '../GalleryPrivacyPanel.vue'
import GalleryRetentionPanel from '../GalleryRetentionPanel.vue'

defineProps<{ gallery: Gallery }>()
const emit = defineEmits<{ archive: []; deleted: [] }>()
</script>

<template>
	<section class="settings-section">
		<div class="section-heading">
			<h2>{{ t('proofing_gallery', 'Privacy') }}</h2><p>{{ t('proofing_gallery', 'Export the gallery data or delete the gallery permanently.') }}</p>
		</div>
		<p v-if="gallery.status === 'archived'">
			{{ t('proofing_gallery', 'While this gallery is archived, clients cannot use its public links.') }}
		</p>
		<!-- Overview and export work at any time; only deletion waits for the archive, so clients cannot add records meanwhile. -->
		<GalleryPrivacyPanel :gallery-id="gallery.id"
			:archived="gallery.status === 'archived'"
			:can-archive="gallery.permissions.canArchive"
			@archive="emit('archive')"
			@deleted="emit('deleted')" />
		<GalleryRetentionPanel v-if="gallery.status === 'archived'" :gallery="gallery" />
	</section>
</template>
