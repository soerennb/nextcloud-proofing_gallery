<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import type { GallerySettings } from '../../domain/gallerySettings.ts'
import type { Gallery } from '../../types.ts'
import FeedbackPermissionFields from '../FeedbackPermissionFields.vue'

defineProps<{ gallery: Gallery }>()
const settings = defineModel<GallerySettings>('settings', { required: true })
function updateSelectionDueDate(event: Event) {
	const value = (event.target as HTMLInputElement).value
	settings.value.review.selectionDueDate = value || null
}
</script>

<template>
	<section class="settings-section feedback-rules">
		<div class="section-heading">
			<h2>{{ t('proofing_gallery', 'Feedback rules') }}</h2><p>{{ t('proofing_gallery', 'Choose what clients can contribute.') }}</p>
		</div>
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
	</section>
</template>

<style scoped>
.feedback-rules { display: grid; gap: 16px; }

.selection-rules { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr)); gap: 12px; align-items: end; }

.selection-rules label { display: grid; gap: 6px; }

.selection-rules input[type=date] { min-height: 44px; max-width: 100%; padding: 8px; border: 1px solid var(--color-border-maxcontrast); border-radius: var(--border-radius-large); background: var(--color-main-background); color: var(--color-main-text); }
</style>
