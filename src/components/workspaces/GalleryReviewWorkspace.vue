<script setup lang="ts">
import { t } from '../../l10n.ts'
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
const commentCount = ref(0)
const noRounds = ref(false)
const noSelections = ref(false)
const expanded = ref(false)
const commentsFirst = computed(() => (!props.focusedArea || props.focusedArea === 'round') && !props.focusedLinkId && commentCount.value > 0 && noRounds.value && noSelections.value)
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
	<section ref="workspace" class="settings-section review-workspace" :class="{ 'review-workspace--comments': commentsFirst && !expanded }">
		<ReviewWorkflowPanel v-if="gallery.permissions.role === 'owner'"
			v-show="!commentsFirst || expanded"
			:gallery-id="gallery.id"
			:focused-link-id="focusedArea !== 'selections' && focusedArea !== 'inbox' ? focusedLinkId : null"
			:task-filter="focusedArea === 'reviews' || focusedArea === 'overdue' ? focusedArea : undefined"
			:can-manage-access="gallery.permissions.canManageAccess && gallery.deliveryMode === 'standard' && gallery.status !== 'archived'"
			@empty="noRounds = $event"
			@open-link-settings="emit('open-link-settings', $event)" />
		<SelectionManager v-if="gallery.permissions.role === 'owner'"
			v-show="!commentsFirst || expanded"
			:key="`selections-${selectionLinkId ?? 0}`"
			:gallery-id="gallery.id"
			:editable="true"
			:link-id="selectionLinkId"
			:can-manage-access="gallery.permissions.canManageAccess && gallery.deliveryMode === 'standard' && gallery.status !== 'archived'"
			:ratings-available="gallery.availableCapabilities.guestRatings?.allowed === true"
			@empty="noSelections = $event"
			@clear-link="selectionLinkId = null"
			@open-link-settings="emit('open-link-settings', $event)" />
		<ClientComments v-if="gallery.permissions.role === 'owner' && settings.mode === 'collaboration'"
			:gallery="gallery"
			:gallery-id="gallery.id"
			@count="commentCount = $event" />
		<button v-if="commentsFirst"
			type="button"
			class="review-toggle"
			:aria-expanded="expanded"
			@click="expanded = !expanded">
			{{ expanded ? t('proofing_gallery', 'Hide rounds and selections') : t('proofing_gallery', 'Show rounds and selections') }}
		</button>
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

.review-toggle { align-self: start; margin-block: 12px; }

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

.review-workspace--comments > .client-comments { margin-block-start: 0; padding-block-start: 0; border-block-start: 0; }
</style>
