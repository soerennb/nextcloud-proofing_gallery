<script setup lang="ts">
import { computed, useId } from 'vue'
import { t } from '@nextcloud/l10n'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { EffectiveCapabilities } from '../types.ts'
import { feedbackBlock, feedbackBlockMessage, feedbackFeatures, feedbackLabels } from '../domain/feedbackPermissions.ts'
import type { FeedbackFeature, FeedbackPermissions } from '../domain/feedbackPermissions.ts'

const props = defineProps<{
	settings: GallerySettings
	availableCapabilities: EffectiveCapabilities
	permissions: FeedbackPermissions
	context: 'gallery' | 'link'
	inherited?: boolean
}>()
const emit = defineEmits<{ change: [feature: FeedbackFeature, enabled: boolean] }>()
const fieldId = useId()
const labels = feedbackLabels()
// Features the administrator turned off are named once instead of shown as dead switches.
const administratorDisabled = computed(() => feedbackFeatures.filter(feature => feature !== 'colors' && reason(feature) === 'administrator'))
// Colour labels stay a photographer tool: clients no longer see them, so the switch is gone too.
const visibleFeatures = computed(() => feedbackFeatures.filter(feature => feature !== 'colors' && reason(feature) !== 'administrator'))
function reason(feature: FeedbackFeature) {
	return feedbackBlock(feature, props.settings, props.availableCapabilities, props.context === 'link' ? props.permissions : undefined)
}
function hint(feature: FeedbackFeature): string {
	const blocked = feedbackBlockMessage(reason(feature))
	if (blocked) return blocked
	// Clients get one gesture: with selections on, they choose photos instead of liking them.
	if (feature === 'likes' && props.permissions.likes && props.permissions.selections) return t('proofing_gallery', 'Clients choose photos for their selection here, so the heart stays hidden.')
	return props.inherited ? t('proofing_gallery', 'Inherited from the gallery.') : ''
}
function disabled(feature: FeedbackFeature): boolean {
	return props.inherited === true || (feature === 'annotations' && !props.permissions.comments) || ['administrator', 'mode', 'comments'].includes(reason(feature) ?? '')
}
</script>

<template>
	<div class="feedback-permission-fields">
		<div v-for="feature in visibleFeatures" :key="feature" class="feedback-permission-field">
			<NcCheckboxRadioSwitch :model-value="permissions[feature]"
				type="switch"
				:disabled="disabled(feature)"
				:aria-describedby="hint(feature) ? `${fieldId}-${feature}` : undefined"
				@update:model-value="emit('change', feature, $event)">
				{{ labels[feature] }}
			</NcCheckboxRadioSwitch>
			<p v-if="hint(feature)" :id="`${fieldId}-${feature}`" class="feedback-permission-field__hint">
				{{ hint(feature) }}
			</p>
		</div>
	</div>
	<p v-if="administratorDisabled.length" class="feedback-permission-field__hint">
		{{ t('proofing_gallery', 'Turned off for this Nextcloud by your administrator: {features}.', { features: administratorDisabled.map(feature => labels[feature]).join(', ') }) }}
	</p>
</template>

<style scoped>
.feedback-permission-fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: 18px 24px; width: 100%; }

.feedback-permission-field { min-width: 0; }

.feedback-permission-field__hint { max-width: 65ch; margin: 4px 0 0; color: var(--color-text-maxcontrast); font-size: 13px; line-height: 1.5; overflow-wrap: anywhere; }
</style>
