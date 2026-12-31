<script setup lang="ts">
import { n, t } from '../l10n.ts'
import { checkmarkCircle, checkmarkCircleOutline, closeCircle, closeCircleOutline, heart, heartOutline } from 'ionicons/icons'
import { IonIcon } from '@ionic/vue'
import { computed, ref, watch } from 'vue'

import { selectionProgress, selectionRangeLabel } from '../domain/selectionRules.ts'
import type { SelectionRules } from '../domain/selectionRules.ts'

export type LightboxDecision = 'like' | 'select' | 'reject'

const props = defineProps<{
	itemId: number
	canLike: boolean
	liked: boolean
	canSelect: boolean
	selected: boolean
	selectedCount: number
	rules: SelectionRules
	canDecide: boolean
	decision: 'none' | 'pick' | 'reject'
	compact: boolean
	hidden: boolean
}>()
const emit = defineEmits<{ like: []; select: []; decide: [pick: 'none' | 'pick' | 'reject'] }>()

const visible = computed(() => props.canLike || props.canSelect || props.canDecide)
const rangeLabel = computed(() => selectionRangeLabel(props.rules))
const progress = computed(() => selectionProgress(props.selectedCount, props.rules))
const announcement = ref('')
const explainReject = ref(false)
let pending = false
let explained = false

// Runs one decision for the open photo; returns false when this gallery does not offer it.
function act(kind: LightboxDecision): boolean {
	if (kind === 'like' && props.canLike) emit('like')
	else if (kind === 'select' && props.canSelect) emit('select')
	else if (kind === 'select' && props.canDecide) emit('decide', props.decision === 'pick' ? 'none' : 'pick')
	else if (kind === 'reject' && props.canDecide) emit('decide', props.decision === 'reject' ? 'none' : 'reject')
	else return false
	pending = true
	return true
}

function summary(): string {
	const parts = []
	if (props.canLike) parts.push(props.liked ? t('proofing_gallery', 'Liked') : t('proofing_gallery', 'Not liked'))
	if (props.canSelect) {
		parts.push(props.selected ? t('proofing_gallery', 'In your selection') : t('proofing_gallery', 'Not in your selection'))
		parts.push(n('proofing_gallery', '%n selected', '%n selected', props.selectedCount))
	}
	if (props.canDecide && props.decision !== 'none') parts.push(props.decision === 'pick' ? t('proofing_gallery', 'Kept') : t('proofing_gallery', 'Set aside'))
	return parts.join(' · ')
}

// Only a guest's own action is announced; browsing to another photo stays quiet.
watch(() => [props.liked, props.selected, props.selectedCount, props.decision], () => {
	if (!pending) return
	pending = false
	announcement.value = summary()
	explainReject.value = !explained && props.decision === 'reject'
	if (explainReject.value) explained = true
})
watch(() => props.itemId, () => { pending = false; explainReject.value = false; announcement.value = '' })

defineExpose({ act })
</script>

<template>
	<div v-if="visible"
		class="lightbox-decisions"
		:class="{ 'lightbox-decisions--compact': compact, 'lightbox-decisions--hidden': hidden && !compact }"
		:inert="hidden"
		role="group"
		:aria-label="t('proofing_gallery', 'Your choice for this photo')">
		<button v-if="canLike"
			type="button"
			class="lightbox-decisions__action"
			:aria-pressed="liked"
			aria-keyshortcuts="L"
			@click="act('like')">
			<IonIcon :icon="liked ? heart : heartOutline" aria-hidden="true" />
			<span>{{ t('proofing_gallery', 'Like') }}</span>
		</button>
		<button v-if="canSelect"
			type="button"
			class="lightbox-decisions__action lightbox-decisions__action--select"
			:aria-pressed="selected"
			aria-keyshortcuts="P"
			@click="act('select')">
			<IonIcon :icon="selected ? checkmarkCircle : checkmarkCircleOutline" aria-hidden="true" />
			<span>{{ t('proofing_gallery', 'Choose') }}</span>
		</button>
		<button v-if="canDecide && !canSelect"
			type="button"
			class="lightbox-decisions__action lightbox-decisions__action--select"
			:aria-pressed="decision === 'pick'"
			aria-keyshortcuts="P"
			@click="act('select')">
			<IonIcon :icon="decision === 'pick' ? checkmarkCircle : checkmarkCircleOutline" aria-hidden="true" />
			<span>{{ t('proofing_gallery', 'Keep') }}</span>
		</button>
		<button v-if="canDecide"
			type="button"
			class="lightbox-decisions__action"
			:aria-pressed="decision === 'reject'"
			aria-keyshortcuts="X"
			@click="act('reject')">
			<IonIcon :icon="decision === 'reject' ? closeCircle : closeCircleOutline" aria-hidden="true" />
			<span>{{ t('proofing_gallery', 'Set aside') }}</span>
		</button>
		<p v-if="canSelect" class="lightbox-decisions__count" :data-progress="progress">
			<strong>{{ n('proofing_gallery', '%n selected', '%n selected', selectedCount) }}</strong>
			<span v-if="rangeLabel">{{ rangeLabel }}</span>
		</p>
		<p v-if="explainReject" class="decision-hint" role="status">
			{{ t('proofing_gallery', 'The photographer sees the total set aside. Tap Set aside again to undo.') }}
		</p>
		<span class="lightbox-decisions__status" aria-live="polite" aria-atomic="true">{{ announcement }}</span>
	</div>
</template>

<style scoped>
.lightbox-decisions {
	position: absolute;
	z-index: 7;
	bottom: var(--lightbox-decisions-bottom, 18px);
	inset-inline: 0;
	display: flex;
	width: fit-content;
	align-items: center;
	gap: 4px;
	max-width: calc(100% - 32px);
	margin-inline: auto;
	padding: 6px;
	border: 1px solid rgb(255 255 255 / 12%);
	border-radius: 28px;
	background: rgb(28 28 30 / 92%);
	box-shadow: 0 10px 32px rgb(0 0 0 / 34%);
	color: #fff;
	transition: opacity 160ms ease, transform 220ms cubic-bezier(.32, .72, 0, 1);
	pointer-events: auto;
}

.lightbox-decisions__action {
	display: inline-flex;
	align-items: center;
	gap: 7px;
	min-width: 44px;
	min-height: 44px;
	padding: 0 16px;
	border: 0;
	border-radius: 999px;
	background: transparent;
	color: inherit;
	font: inherit;
	font-size: 14px;
	font-weight: 650;
	cursor: pointer;
}

.lightbox-decisions__action ion-icon { font-size: 22px; }

.lightbox-decisions__action:hover { background: rgb(255 255 255 / 10%); }

.lightbox-decisions__action:focus-visible { outline: 2px solid var(--gallery-accent); outline-offset: 2px; }

.lightbox-decisions__action[aria-pressed="true"] { background: var(--gallery-accent); color: var(--proofing-public-accent-contrast, #fff); }

.lightbox-decisions__count { display: grid; gap: 1px; margin: 0; padding: 0 14px 0 10px; border-inline-start: 1px solid rgb(255 255 255 / 16%); line-height: 1.2; white-space: nowrap; }

.lightbox-decisions__count strong { font-size: 14px; }

.lightbox-decisions__count span { color: rgb(255 255 255 / 72%); font-size: 12px; }

.lightbox-decisions__count[data-progress="high"] strong { color: #fdba74; }

.decision-hint { position: absolute; bottom: 100%; inset-inline: 0; margin: 0 0 6px; padding: 8px; border-radius: 8px; background: #191919; color: white; font-size: 13px; line-height: 1.4; text-align: center; pointer-events: none; }

.lightbox-decisions__status { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

/* Phones: the bar spans the thumb zone above the filmstrip; labels stay visible because the icons alone are ambiguous. */
.lightbox-decisions--compact {
	position: relative;
	bottom: auto;
	justify-content: space-between;
	width: auto;
	max-width: none;
	margin: 0 0 6px;
}

.lightbox-decisions--compact .lightbox-decisions__action { flex: 1 1 0; flex-direction: column; justify-content: center; gap: 2px; min-width: 0; min-height: 52px; padding: 4px; border-radius: 18px; font-size: 12px; }

.lightbox-decisions--compact .lightbox-decisions__count { padding: 0 8px; }

.lightbox-decisions--hidden { opacity: 0; transform: translateY(calc(100% + 24px)); pointer-events: none; }

@media (prefers-reduced-motion: reduce) {
	.lightbox-decisions { transition: none; }
}
</style>
