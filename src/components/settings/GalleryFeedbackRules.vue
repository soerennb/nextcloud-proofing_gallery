<script setup lang="ts">
import StudioTextField from '../StudioTextField.vue'
import { t } from '../../l10n.ts'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import type { GallerySettings } from '../../domain/gallerySettings.ts'
import type { Gallery } from '../../types.ts'
import FeedbackPermissionFields from '../FeedbackPermissionFields.vue'
import { formatDate } from '../../domain/dateFormat.ts'
import { computed } from 'vue'

defineProps<{ gallery: Gallery }>()
const settings = defineModel<GallerySettings>('settings', { required: true })
// An empty maximum means no limit; the stored value stays 0, so nobody has to know that convention.
const selectionMaximum = computed({
	get: () => settings.value.review.selectionMaximum > 0 ? settings.value.review.selectionMaximum : '',
	set: (value: number | string) => { settings.value.review.selectionMaximum = Math.max(0, Math.round(Number(value) || 0)) },
})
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
		<div class="selection-rules">
			<StudioTextField v-model.number="settings.review.selectionMinimum"
				type="number"
				min="0"
				max="1000"
				:label="t('proofing_gallery', 'Minimum photos before submission')" />
			<StudioTextField v-model="selectionMaximum"
				type="number"
				min="1"
				max="1000"
				:placeholder="t('proofing_gallery', 'No limit')"
				:helper-text="t('proofing_gallery', 'Leave empty for no limit.')"
				:label="t('proofing_gallery', 'Maximum photos')" />
			<label class="studio-field"><span class="studio-field__label">{{ t('proofing_gallery', 'Default selection due date') }}</span><input :value="settings.review.selectionDueDate ?? ''" type="date" @input="updateSelectionDueDate"><small v-if="settings.review.selectionDueDate" class="studio-field__help">{{ t('proofing_gallery', 'Clients see: {date}', { date: formatDate(settings.review.selectionDueDate) }) }}</small></label>
		</div>
		<p>{{ t('proofing_gallery', 'Client star ratings and picks or rejects are private to each reviewer and the gallery owner. Each link can restrict the feedback enabled here.') }}</p>
		<FeedbackPermissionFields :settings="settings"
			:available-capabilities="gallery.availableCapabilities"
			:permissions="settings.review"
			context="gallery"
			@change="(feature, enabled) => settings.review[feature] = enabled" />
		<div v-if="settings.mode === 'collaboration'" class="color-labels">
			<div v-for="(_, index) in settings.review.colorLabels" :key="index" class="color-label-row">
				<NcCheckboxRadioSwitch v-model="settings.review.colorEnabled[index]" :aria-label="t('proofing_gallery', 'Enable color {number}', { number: index + 1 })" /><StudioTextField v-model="settings.review.colorLabels[index]"
					:name="`colorLabel${index}`"
					:disabled="!settings.review.colorEnabled[index]"
					:label="t('proofing_gallery', 'Color {number}', { number: index + 1 })" />
			</div>
		</div>
		<!-- Uploads are their own topic: clients send files rather than give feedback on yours. -->
		<template v-if="gallery.sourceType === 'folder'">
			<div class="section-heading feedback-rules__uploads">
				<h3>{{ t('proofing_gallery', 'Guest uploads') }}</h3><p>{{ t('proofing_gallery', 'Clients can send their own files; you approve them before they join the gallery.') }}</p>
			</div>
			<NcCheckboxRadioSwitch v-model="settings.delivery.guestUploads" type="switch">
				{{ t('proofing_gallery', 'Allow guest uploads to an inbox') }}
			</NcCheckboxRadioSwitch>
		</template>
	</section>
</template>

<style scoped>
.feedback-rules { display: grid; gap: 16px; }

.selection-rules { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr)); gap: 12px; align-items: start; }

.selection-rules label { display: grid; gap: 6px; }

.feedback-rules__uploads { padding-top: 20px; border-top: 1px solid var(--studio-line); }

.feedback-rules__uploads h3 { margin: 0; font: var(--studio-type-subsection); }

.selection-rules input[type=date] { min-height: 44px; max-width: 100%; padding: 8px; border: 1px solid var(--color-border-maxcontrast); border-radius: var(--border-radius-large); background: var(--color-main-background); color: var(--color-main-text); }
</style>
