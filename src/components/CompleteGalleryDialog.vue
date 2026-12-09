<script setup lang="ts">
import { n, t } from '@nextcloud/l10n'
import { showError, showSuccess } from '@nextcloud/dialogs'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import { computed, onMounted, ref } from 'vue'

import { completeGallery, fetchGallery } from '../services/galleryApi.ts'
import type { Gallery } from '../types.ts'

const props = defineProps<{ galleryId: number }>()
const emit = defineEmits<{ cancel: []; completed: [gallery: Gallery] }>()
const gallery = ref<Gallery | null>(null)
const loading = ref(true)
const busy = ref(false)
const pendingItems = computed(() => {
	const attention = gallery.value?.attention
	if (!attention) return []
	return [
		attention.openSelections && n('proofing_gallery', '%n open selection', '%n open selections', attention.openSelections),
		attention.overdueReviews && n('proofing_gallery', '%n review is overdue', '%n reviews are overdue', attention.overdueReviews),
		attention.submittedReviews && n('proofing_gallery', '%n review awaits your decision', '%n reviews await your decision', attention.submittedReviews),
		attention.uploadsAwaitingReview && n('proofing_gallery', '%n upload to approve', '%n uploads to approve', attention.uploadsAwaitingReview),
	].filter(Boolean)
})

async function load() {
	loading.value = true
	try {
		gallery.value = await fetchGallery(props.galleryId)
	} catch {
		gallery.value = null
	} finally { loading.value = false }
}

async function confirm() {
	if (busy.value || !gallery.value?.permissions.canEdit) return
	busy.value = true
	try {
		emit('completed', await completeGallery(props.galleryId))
		showSuccess(t('proofing_gallery', 'Gallery marked as complete.'))
	} catch {
		showError(t('proofing_gallery', 'The gallery could not be completed. Try again in a moment.'))
	} finally { busy.value = false }
}

onMounted(load)
</script>

<template>
	<NcDialog
		:open="true"
		:name="t('proofing_gallery', 'Mark gallery as complete')"
		:no-close="busy"
		@update:open="open => { if (!open) emit('cancel') }">
		<p v-if="loading" role="status">
			{{ t('proofing_gallery', 'Loading…') }}
		</p>
		<template v-else-if="gallery">
			<p v-if="pendingItems.length">
				{{ t('proofing_gallery', 'Review what is still open before completing this gallery.') }}
			</p>
			<ul v-if="pendingItems.length">
				<li v-for="item in pendingItems" :key="item">
					{{ item }}
				</li>
			</ul>
			<p v-else-if="gallery.attention">
				{{ t('proofing_gallery', 'There are no open selections, review decisions or uploads to approve.') }}
			</p>
			<p v-if="gallery.settings.lifecycle.enabled && gallery.settings.lifecycle.trigger === 'after_completion'">
				{{ t('proofing_gallery', 'Link revocation is scheduled {revokeDays} days after completion. The gallery is archived {archiveDays} days after revocation.', { revokeDays: gallery.settings.lifecycle.revokeAfterDays, archiveDays: gallery.settings.lifecycle.archiveAfterDays }) }}
			</p>
			<p v-else-if="gallery.settings.lifecycle.enabled">
				{{ t('proofing_gallery', 'Gallery completion does not change the fixed revocation date.') }}
			</p>
		</template>
		<p v-else role="alert">
			{{ t('proofing_gallery', 'Could not check the gallery before completing it. Try again.') }}
		</p>
		<template #actions>
			<NcButton :disabled="busy" @click="emit('cancel')">
				{{ t('proofing_gallery', 'Cancel') }}
			</NcButton>
			<NcButton v-if="!loading && !gallery" @click="load">
				{{ t('proofing_gallery', 'Try again') }}
			</NcButton>
			<NcButton v-else
				variant="primary"
				:disabled="busy || loading || !gallery?.permissions.canEdit"
				@click="confirm">
				{{ t('proofing_gallery', 'Complete gallery') }}
			</NcButton>
		</template>
	</NcDialog>
</template>
