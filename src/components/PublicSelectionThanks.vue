<script setup lang="ts">
import { IonModal } from '@ionic/vue'
import { n, t } from '../l10n.ts'

defineProps<{
	open: boolean
	count: number
	coverUrl: string | null
	studioName: string
}>()
const emit = defineEmits<{ close: [] }>()
</script>

<template>
	<IonModal :is-open="open"
		class="proofing-public-overlay selection-thanks"
		:aria-label="t('proofing_gallery', 'Thank you for your selection')"
		@did-dismiss="emit('close')">
		<div class="selection-thanks__page">
			<img v-if="coverUrl"
				class="selection-thanks__photo"
				:src="coverUrl"
				alt="">
			<div class="selection-thanks__copy">
				<p class="selection-thanks__kicker">
					{{ n('proofing_gallery', '%n photo sent', '%n photos sent', count) }}
				</p>
				<h2 id="selection-thanks-title">
					{{ t('proofing_gallery', 'Thank you for your selection') }}
				</h2>
				<p>
					{{ studioName
						? t('proofing_gallery', '{studio} has your choice and will get back to you.', { studio: studioName })
						: t('proofing_gallery', 'Your photographer has your choice and will get back to you.') }}
				</p>
				<button type="button" class="selection-thanks__back" @click="emit('close')">
					{{ t('proofing_gallery', 'Back to the gallery') }}
				</button>
			</div>
		</div>
	</IonModal>
</template>

<style scoped>
.selection-thanks { --width: min(720px, calc(100% - 32px)); --height: auto; --border-radius: 22px; }

.selection-thanks__page { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr); max-height: min(560px, calc(100dvh - 48px)); background: var(--proofing-overlay-surface); color: var(--proofing-overlay-text); font-family: "Geist Variable", sans-serif; }

.selection-thanks__photo { width: 100%; height: 100%; min-height: 320px; object-fit: cover; }

.selection-thanks__copy { display: grid; align-content: center; gap: 12px; padding: 36px 32px; }

.selection-thanks__kicker { margin: 0; color: var(--proofing-overlay-muted); font-size: 13px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }

.selection-thanks__copy h2 { margin: 0; font-family: "Newsreader Variable", Georgia, serif; font-size: clamp(28px, 4vw, 40px); font-weight: 400; letter-spacing: -.025em; line-height: 1.05; text-wrap: balance; }

.selection-thanks__copy p:not(.selection-thanks__kicker) { margin: 0; color: var(--proofing-overlay-muted); font-size: 15px; line-height: 1.5; text-wrap: pretty; }

.selection-thanks__back { justify-self: start; min-height: 46px; margin: 10px 0 0; padding: 0 22px; border: 0; border-radius: 999px; background: var(--proofing-public-accent, #e85d4a); color: var(--proofing-public-accent-contrast, #fff); cursor: pointer; font: inherit; font-weight: 700; }

/* Nextcloud recolours every hovered or focused button; on touch screens that state sticks after a tap. */
.selection-thanks__page .selection-thanks__back:is(:hover, :focus, :active):not(:disabled) { background: var(--proofing-public-accent, #e85d4a); color: var(--proofing-public-accent-contrast, #fff); }

.selection-thanks__back:focus-visible { outline: 3px solid var(--proofing-public-accent, #e85d4a); outline-offset: 3px; }

@media (max-width: 560px) {
	.selection-thanks__page { grid-template-columns: 1fr; }
	.selection-thanks__photo { min-height: 0; max-height: 42dvh; aspect-ratio: 4 / 3; }
	.selection-thanks__copy { padding: 24px 22px 26px; }
	.selection-thanks__back { justify-self: stretch; }
}
</style>
