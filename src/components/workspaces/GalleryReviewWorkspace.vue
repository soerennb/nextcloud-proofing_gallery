<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'

import type { GallerySettings } from '../../domain/gallerySettings.ts'
import type { GalleryReviewArea } from '../../domain/gallerySettingsOptions.ts'
import type { Gallery } from '../../types.ts'
import GalleryActivity from '../GalleryActivity.vue'
import ReviewWorkflowPanel from '../ReviewWorkflowPanel.vue'
import SelectionManager from '../SelectionManager.vue'
import GalleryCompletionCard from '../GalleryCompletionCard.vue'
import ClientComments from '../ClientComments.vue'

const props = defineProps<{ gallery: Gallery; focusedLinkId?: number | null; focusedArea?: GalleryReviewArea }>()
const emit = defineEmits<{ 'open-link-settings': [linkId?: number] }>()
const settings = defineModel<GallerySettings>('settings', { required: true })
const workspace = ref<HTMLElement | null>(null)
const inboxLinkId = ref(props.focusedArea === 'inbox' ? props.focusedLinkId ?? null : null)
const selectionLinkId = ref(props.focusedArea === 'selections' ? props.focusedLinkId : null)
// Guest uploads appear only while uploads are on, or while some still wait for a decision.
const uploadsRelevant = computed(() => settings.value.delivery.guestUploads || (props.gallery.attention?.uploadsAwaitingReview ?? 0) > 0 || props.focusedArea === 'inbox')

onMounted(() => {
	if (props.focusedArea === 'reviews' || props.focusedArea === 'overdue') workspace.value?.querySelector<HTMLElement>('.review-panel h2')?.focus()
	if (props.focusedArea === 'selections') workspace.value?.querySelector<HTMLElement>('.selection-manager h2')?.focus()
	if (props.focusedArea === 'inbox') workspace.value?.querySelector<HTMLElement>('.activity-panel h2')?.focus()
})

</script>

<template>
	<!-- One surface in a fixed order: decisions, selections, comments, guest uploads. Sections are divided by hairlines, not nested cards. -->
	<section ref="workspace" class="settings-section review-workspace">
		<ReviewWorkflowPanel v-if="gallery.permissions.role === 'owner'"
			:gallery-id="gallery.id"
			:focused-link-id="focusedArea !== 'selections' && focusedArea !== 'inbox' ? focusedLinkId : null"
			:task-filter="focusedArea === 'reviews' || focusedArea === 'overdue' ? focusedArea : undefined"
			:can-manage-access="gallery.permissions.canManageAccess && gallery.deliveryMode === 'standard' && gallery.status !== 'archived'"
			@open-link-settings="emit('open-link-settings', $event)" />
		<SelectionManager v-if="gallery.permissions.role === 'owner'"
			:key="`selections-${selectionLinkId ?? 0}`"
			:gallery-id="gallery.id"
			:editable="true"
			:link-id="selectionLinkId"
			:can-manage-access="gallery.permissions.canManageAccess && gallery.deliveryMode === 'standard' && gallery.status !== 'archived'"
			:ratings-available="gallery.availableCapabilities.guestRatings?.allowed === true"
			@clear-link="selectionLinkId = null"
			@open-link-settings="emit('open-link-settings', $event)" />
		<ClientComments v-if="gallery.permissions.role === 'owner' && settings.mode === 'collaboration'" :gallery-id="gallery.id" />
		<GalleryActivity v-if="uploadsRelevant"
			:key="`inbox-${inboxLinkId ?? 0}`"
			:gallery-id="gallery.id"
			mode="inbox"
			:editable="gallery.permissions.canEdit"
			:link-id="inboxLinkId"
			:can-manage-access="gallery.permissions.canManageAccess && gallery.deliveryMode === 'standard' && gallery.status !== 'archived'"
			@clear-link="inboxLinkId = null"
			@open-link-settings="emit('open-link-settings', $event)" />
		<GalleryCompletionCard v-if="gallery.workflowState === 'completed'" :gallery="gallery" :settings="settings" />
	</section>
</template>

<style scoped>
.review-workspace { gap: 0; }

.review-workspace > :deep(.review-panel) { margin-block: 0; }

.review-workspace > :deep(.selection-manager),
.review-workspace > .client-comments,
.review-workspace > :deep(.activity-panel) {
	margin: 28px 0 0;
	padding: 28px 0 0;
	border: 0;
	border-block-start: 1px solid var(--studio-line);
	border-radius: 0;
	background: none;
}

.review-workspace > .workflow-completion { margin-block-start: 28px; }
</style>
