<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { onMounted, ref } from 'vue'

import type { GallerySettings } from '../../domain/gallerySettings.ts'
import type { GalleryReviewArea } from '../../domain/gallerySettingsOptions.ts'
import type { Gallery } from '../../types.ts'
import GalleryActivity from '../GalleryActivity.vue'
import ReviewWorkflowPanel from '../ReviewWorkflowPanel.vue'
import SelectionManager from '../SelectionManager.vue'
import FeedbackPermissionFields from '../FeedbackPermissionFields.vue'

const props = defineProps<{ gallery: Gallery; focusedLinkId?: number | null; focusedArea?: GalleryReviewArea }>()
const emit = defineEmits<{ complete: []; 'open-link-settings': [linkId?: number] }>()
const settings = defineModel<GallerySettings>('settings', { required: true })
const workspace = ref<HTMLElement | null>(null)
// Without review rounds, selections and guest uploads are what this gallery collects, so they lead.
const roundsIdle = ref(false)
const inboxLinkId = ref(props.focusedArea === 'inbox' ? props.focusedLinkId ?? null : null)
const selectionLinkId = ref(props.focusedArea === 'selections' ? props.focusedLinkId : null)

onMounted(() => {
	if (props.focusedArea === 'reviews' || props.focusedArea === 'overdue') workspace.value?.querySelector<HTMLElement>('.review-panel h2')?.focus()
	if (props.focusedArea === 'selections') workspace.value?.querySelector<HTMLElement>('.selection-manager h2')?.focus()
	if (props.focusedArea === 'inbox') workspace.value?.querySelector<HTMLElement>('.activity-panel h2')?.focus()
})

function updateSelectionDueDate(event: Event) {
	const value = (event.target as HTMLInputElement).value
	settings.value.review.selectionDueDate = value || null
}
</script>

<template>
	<section ref="workspace" class="settings-section review-workspace" :class="{ 'review-workspace--rounds-idle': roundsIdle }">
		<ReviewWorkflowPanel v-if="gallery.permissions.role === 'owner'"
			:gallery-id="gallery.id"
			:focused-link-id="focusedArea !== 'selections' && focusedArea !== 'inbox' ? focusedLinkId : null"
			:task-filter="focusedArea === 'reviews' || focusedArea === 'overdue' ? focusedArea : undefined"
			:can-manage-access="gallery.permissions.canManageAccess && gallery.deliveryMode === 'standard' && gallery.status !== 'archived'"
			@rounds="roundsIdle = !$event"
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
		<GalleryActivity :key="`inbox-${inboxLinkId ?? 0}`"
			:gallery-id="gallery.id"
			mode="inbox"
			:editable="gallery.permissions.canEdit"
			:link-id="inboxLinkId"
			:can-manage-access="gallery.permissions.canManageAccess && gallery.deliveryMode === 'standard' && gallery.status !== 'archived'"
			@clear-link="inboxLinkId = null"
			@open-link-settings="emit('open-link-settings', $event)" />
		<div v-if="gallery.workflowState === 'completed' || gallery.permissions.canEdit" class="workflow-completion">
			<div>
				<strong>{{ gallery.workflowState === 'completed' ? t('proofing_gallery', 'Gallery marked as complete.') : t('proofing_gallery', 'Gallery completion') }}</strong>
				<span v-if="gallery.workflowState === 'completed' && settings.lifecycle.enabled && settings.lifecycle.trigger === 'after_completion'">{{ t('proofing_gallery', 'Configured lifecycle rules now count from the completion date.') }}</span>
			</div>
			<NcButton v-if="gallery.workflowState !== 'completed' && gallery.permissions.canEdit && gallery.status !== 'archived'"
				@click="emit('complete')">
				{{ t('proofing_gallery', 'Mark gallery as complete') }}
			</NcButton>
		</div>

		<details v-if="gallery.permissions.canEdit" class="review-config">
			<summary><strong>{{ t('proofing_gallery', 'Configure review') }}</strong> <span>{{ t('proofing_gallery', 'Choose what clients can contribute.') }}</span></summary>
			<div class="review-config__content">
				<NcCheckboxRadioSwitch :model-value="settings.review.visibility === 'collaborative'" type="switch" @update:model-value="settings.review.visibility = $event ? 'collaborative' : 'private'">
					{{ t('proofing_gallery', 'Reviewers see each other’s feedback') }}
				</NcCheckboxRadioSwitch>
				<NcCheckboxRadioSwitch v-if="gallery.sourceType === 'folder'" v-model="settings.delivery.guestUploads" type="switch">
					{{ t('proofing_gallery', 'Allow guest uploads to an inbox') }}
				</NcCheckboxRadioSwitch>
				<div class="selection-rules">
					<NcTextField v-model.number="settings.review.selectionMinimum"
						type="number"
						min="0"
						max="1000"
						:label="t('proofing_gallery', 'Minimum photos before submission')" />
					<NcTextField v-model.number="settings.review.selectionMaximum"
						type="number"
						min="0"
						max="1000"
						:label="t('proofing_gallery', 'Maximum photos (0 means unlimited)')" />
					<label><span>{{ t('proofing_gallery', 'Default selection due date') }}</span><input :value="settings.review.selectionDueDate ?? ''" type="date" @input="updateSelectionDueDate"></label>
				</div>
				<p>{{ t('proofing_gallery', 'Client star ratings and picks or rejects are private to each reviewer and the gallery owner. Each link can restrict the feedback enabled here.') }}</p>
				<FeedbackPermissionFields :settings="settings"
					:available-capabilities="gallery.availableCapabilities"
					:permissions="settings.review"
					context="gallery"
					@change="(feature, enabled) => settings.review[feature] = enabled" />
				<div v-if="settings.mode === 'collaboration'" class="color-labels">
					<div v-for="(_, index) in settings.review.colorLabels" :key="index" class="color-label-row">
						<NcCheckboxRadioSwitch v-model="settings.review.colorEnabled[index]" :aria-label="t('proofing_gallery', 'Enable color {number}', { number: index + 1 })" /><NcTextField v-model="settings.review.colorLabels[index]"
							:name="`colorLabel${index}`"
							:disabled="!settings.review.colorEnabled[index]"
							:label="t('proofing_gallery', 'Color {number}', { number: index + 1 })" />
					</div>
				</div>
			</div>
		</details>
	</section>
</template>

<style scoped>
.review-workspace--rounds-idle > :deep(.review-panel) { order: 1; }

.review-workspace--rounds-idle > .workflow-completion,
.review-workspace--rounds-idle > .review-config { order: 2; }

.review-config summary { cursor: pointer; }

.review-config summary strong { margin-inline-end: 8px; }

.review-config summary span { color: var(--color-text-maxcontrast); }

.review-config__content { display: grid; gap: 16px; padding-block-start: 16px; }

.selection-rules { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr)); gap: 12px; align-items: end; }

.selection-rules label { display: grid; gap: 6px; }

.selection-rules input[type=date] { min-height: 44px; max-width: 100%; padding: 8px; border: 1px solid var(--color-border-maxcontrast); border-radius: var(--border-radius-large); background: var(--color-main-background); color: var(--color-main-text); }
</style>
