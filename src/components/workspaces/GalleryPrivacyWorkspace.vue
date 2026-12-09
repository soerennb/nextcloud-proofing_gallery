<script setup lang="ts">
import { t } from '@nextcloud/l10n'

import type { Gallery } from '../../types.ts'
import GalleryPrivacyPanel from '../GalleryPrivacyPanel.vue'
import GalleryRetentionPanel from '../GalleryRetentionPanel.vue'

defineProps<{ gallery: Gallery }>()
</script>

<template>
	<section class="settings-section">
		<div class="section-heading">
			<h2>{{ t('proofing_gallery', 'Privacy') }}</h2><p>{{ t('proofing_gallery', 'Export or remove gallery data without changing the original files.') }}</p>
		</div>
		<template v-if="gallery.status === 'archived'">
			<p>{{ t('proofing_gallery', 'While this gallery is archived, clients cannot use its public links.') }}</p>
			<GalleryPrivacyPanel :gallery-id="gallery.id" />
			<GalleryRetentionPanel :gallery="gallery" />
		</template>
		<p v-else class="privacy-locked">
			{{ t('proofing_gallery', 'Data export and deletion become available after you archive this gallery, so clients cannot change records while they are exported or removed.') }}
		</p>
	</section>
</template>

<style scoped>
.privacy-locked { max-width: 68ch; margin: 0; color: var(--studio-muted, var(--color-text-maxcontrast)); }
</style>
