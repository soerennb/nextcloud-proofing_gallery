<script setup lang="ts">
import { t } from '../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { Gallery } from '../types.ts'

defineProps<{ gallery: Gallery; settings: GallerySettings }>()
const emit = defineEmits<{ complete: [] }>()
</script>

<template>
	<!-- Completion follows delivery: a draft, or a gallery whose folder is missing, has nothing to complete yet. -->
	<div v-if="gallery.workflowState === 'completed' || (gallery.permissions.canEdit && gallery.status === 'published' && gallery.source.state !== 'missing')" class="workflow-completion">
		<div>
			<strong>{{ gallery.workflowState === 'completed' ? t('proofing_gallery', 'Gallery marked as complete.') : t('proofing_gallery', 'Gallery completion') }}</strong>
			<span v-if="gallery.workflowState === 'completed' && settings.lifecycle.enabled && settings.lifecycle.trigger === 'after_completion'">{{ t('proofing_gallery', 'Configured lifecycle rules now count from the completion date.') }}</span>
		</div>
		<NcButton v-if="gallery.workflowState !== 'completed' && gallery.permissions.canEdit && gallery.status !== 'archived'"
			@click="emit('complete')">
			{{ t('proofing_gallery', 'Mark gallery as complete') }}
		</NcButton>
	</div>
</template>
