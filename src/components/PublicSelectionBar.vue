<script setup lang="ts">
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import { IonButton, IonButtons, IonFooter, IonIcon, IonToolbar } from '@ionic/vue'
import { n, t } from '../l10n.ts'
import { checkmarkCircleOutline, downloadOutline } from 'ionicons/icons'
import { computed } from 'vue'

import { reviewIsOpen } from '../domain/publicGalleryStatus.ts'
import type { PublicGalleryStatus } from '../domain/publicGalleryStatus.ts'
import { selectionProgress, selectionRangeLabel } from '../domain/selectionRules.ts'
import type { PublicReviewState } from '../publicTypes.ts'

const props = defineProps<{
	downloadIntent?: boolean
	selecting: boolean
	selectedCount: number
	canSave: boolean
	canDownload: boolean
	saving: boolean
	review: PublicReviewState
	status?: PublicGalleryStatus | null
}>()
const emit = defineEmits<{ start: []; save: []; download: [] }>()

const coarsePointer = window.matchMedia?.('(pointer: coarse)').matches ?? false
const rules = computed(() => props.review.enabled ? props.review.rules : { minimum: 0, maximum: 0 })
// Photos become selectable only after "Select photos", so the hint before that names the button, not a tap on a photo.
const rangeLabel = computed(() => selectionRangeLabel(rules.value)
	|| (!props.selecting
		? props.review.enabled ? t('proofing_gallery', 'Mark your favourites, then save a draft.') : t('proofing_gallery', 'Mark your favourites, then send them.')
		: coarsePointer ? t('proofing_gallery', 'Tap the photos you love') : t('proofing_gallery', 'Click the photos you love')))
const progress = computed(() => selectionProgress(props.selectedCount, rules.value))
const locked = computed(() => props.review.enabled && !reviewIsOpen(props.review.current))
const downloadFirst = computed(() => props.canDownload && (props.downloadIntent || !props.canSave || locked.value))
const visible = computed(() => props.selecting || props.canSave)
</script>

<template>
	<IonFooter v-if="visible"
		id="public-selection-bar"
		tabindex="-1"
		:aria-label="t('proofing_gallery', 'Selection')"
		class="selection-bar public-floating-bar">
		<IonToolbar>
			<div class="selection-bar__summary" aria-live="polite">
				<template v-if="selecting">
					<strong :data-progress="progress">{{ n('proofing_gallery', '%n selected', '%n selected', selectedCount) }}</strong>
					<span>{{ downloadFirst ? t('proofing_gallery', 'Choose photos to download') : rangeLabel }}</span>
				</template>
				<template v-else-if="selectedCount > 0 && canSave && !locked">
					<strong>{{ n('proofing_gallery', '%n selected', '%n selected', selectedCount) }}</strong>
					<span>{{ t('proofing_gallery', 'Not sent yet') }}</span>
				</template>
				<template v-else-if="status">
					<strong :data-progress="['sent', 'approved'].includes(status.tone) ? 'ok' : undefined">{{ status.title }}</strong>
					<span :class="{ 'selection-bar__overdue': ['overdue', 'changes'].includes(status.tone) }">{{ status.text || rangeLabel }}</span>
				</template>
				<span v-else>{{ rangeLabel }}</span>
			</div>
			<IonButtons v-if="!locked || selecting" slot="end">
				<IonButton v-if="selecting && canDownload"
					:class="{ 'selection-bar__primary': downloadFirst }"
					:fill="downloadFirst ? 'solid' : 'clear'"
					shape="round"
					:aria-label="t('proofing_gallery', 'Download selected photos')"
					:disabled="selectedCount === 0"
					@click="emit('download')">
					<span v-if="downloadFirst">{{ t('proofing_gallery', 'Download') }}</span>
					<IonIcon v-else
						slot="icon-only"
						aria-hidden="true"
						:icon="downloadOutline" />
				</IonButton>
				<IonButton v-if="!selecting"
					class="selection-bar__primary"
					fill="solid"
					shape="round"
					@click="emit('start')">
					<IonIcon slot="start" :icon="checkmarkCircleOutline" aria-hidden="true" />
					{{ selectedCount > 0 ? t('proofing_gallery', 'Review selection') : status?.tone === 'sent' ? t('proofing_gallery', 'Send another selection') : t('proofing_gallery', 'Choose photos') }}
				</IonButton>
				<IonButton v-else-if="canSave && !locked && !downloadFirst"
					class="selection-bar__primary"
					fill="solid"
					shape="round"
					:disabled="selectedCount === 0 || saving"
					@click="emit('save')">
					{{ review.enabled ? t('proofing_gallery', 'Save draft') : saving ? t('proofing_gallery', 'Sending…') : t('proofing_gallery', 'Send selection') }}
				</IonButton>
			</IonButtons>
		</IonToolbar>
	</IonFooter>
</template>

<style scoped>
.selection-bar ion-toolbar { --min-height: 60px; --padding-start: 22px; --padding-end: 8px; }

.selection-bar__summary { display: grid; gap: 2px; min-width: 0; }

.selection-bar__summary strong { color: var(--ion-text-color); font-size: 15px; font-weight: 700; }

.selection-bar__summary strong[data-progress="ok"] { color: var(--gallery-accent-readable, var(--ion-text-color)); }

/* The hint may take two lines on a phone rather than lose its end. */
.selection-bar__summary span { display: -webkit-box; overflow: hidden; color: var(--gallery-muted, var(--ion-color-medium)); font-size: 13px; line-height: 1.3; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; text-wrap: pretty; }

.selection-bar__summary span.selection-bar__overdue { color: #c2410c; font-weight: 650; }

.selection-bar ion-button { --color: var(--gallery-accent-readable); }

.selection-bar ion-button.selection-bar__primary {
	min-height: 44px;
	--background: var(--gallery-accent);
	--background-activated: var(--ion-color-primary-shade);
	--background-hover: var(--ion-color-primary-tint);
	--color: var(--proofing-public-accent-contrast, #fff);
	/* Solid toolbar buttons paint --ion-toolbar-color as fill and --ion-toolbar-background as label; the dark palette defines both. */
	--ion-toolbar-color: var(--gallery-accent);
	--ion-toolbar-background: var(--proofing-public-accent-contrast, #fff);
	--padding-start: 18px;
	--padding-end: 18px;
	font-weight: 700;
	letter-spacing: 0;
	text-transform: none;
}
</style>
