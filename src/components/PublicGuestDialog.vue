<script setup lang="ts">
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import { t } from '../l10n.ts'
import { closeOutline } from 'ionicons/icons'

import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonModal, IonTitle, IonToolbar } from '@ionic/vue'
import { computed, ref, useTemplateRef, watch } from 'vue'
import PublicField from './PublicField.vue'

const props = defineProps<{ open: boolean; joining: boolean; viewer?: { displayName: string; email: string | null } | null; purpose?: 'feedback' | 'upload'; error?: string }>()
const name = ref(props.viewer?.displayName ?? '')
const email = ref(props.viewer?.email ?? '')
const emit = defineEmits<{ dismiss: []; submit: [identity: { displayName: string; email: string }] }>()
// The modal is rebuilt for a new purpose only when it opens: rebuilding it while Ionic still animates
// the old one out (the purpose resets on close) left a detached node and a stale selection bar.
const modalKey = ref(props.purpose ?? 'feedback')
watch(() => props.open, open => { if (open) modalKey.value = props.purpose ?? 'feedback' }, { flush: 'sync' })
const title = computed(() => modalKey.value === 'upload'
	? t('proofing_gallery', 'Who is sending photos?')
	: t('proofing_gallery', 'Who is giving feedback?'))
const intro = computed(() => modalKey.value === 'upload'
	? t('proofing_gallery', 'Your name tells the photographer who sent the photos.')
	: t('proofing_gallery', 'Your name keeps comments and selections clear for everyone.'))
const nameInput = useTemplateRef<{ focus(): void }>('nameInput')
// Ionic moves focus to the modal wrapper; the name field is the only useful first stop.
function focusName() { nameInput.value?.focus() }
// The form checks itself and says what is missing under the field, instead of the browser's own bubble.
const nameError = ref(''), emailError = ref('')
const emailInput = useTemplateRef<{ focus(): void }>('emailInput')
watch(name, () => { nameError.value = '' })
watch(email, () => { emailError.value = '' })
function submit() {
	nameError.value = name.value.trim() ? '' : t('proofing_gallery', 'Please enter your name.')
	emailError.value = !email.value.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()) ? '' : t('proofing_gallery', 'Please enter a valid email address, or leave it empty.')
	if (nameError.value) return nameInput.value?.focus()
	if (emailError.value) return emailInput.value?.focus()
	emit('submit', { displayName: name.value.trim(), email: email.value.trim() })
}
</script>

<template>
	<!-- Keyed by purpose: Ionic copies aria-label into its dialog element only when the modal is created. -->
	<IonModal :key="modalKey"
		:is-open="open"
		class="proofing-public-overlay guest-dialog"
		:aria-label="title"
		@did-present="focusName"
		@did-dismiss="$emit('dismiss')">
		<IonHeader>
			<IonToolbar>
				<IonTitle id="proofing-gallery-guest-title" class="guest-dialog__title">
					{{ title }}
				</IonTitle>
				<IonButtons slot="end">
					<IonButton :aria-label="t('proofing_gallery', 'Close')" @click="$emit('dismiss')">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="closeOutline" />
					</IonButton>
				</IonButtons>
			</IonToolbar>
		</IonHeader>
		<IonContent>
			<form class="guest-dialog__form" novalidate @submit.prevent="submit">
				<p>{{ intro }}</p>
				<div class="guest-dialog__fields">
					<PublicField ref="nameInput"
						v-model="name"
						:error="nameError"
						:label="t('proofing_gallery', 'Your name')"
						name="displayName"
						autocomplete="name"
						required
						:maxlength="120" />
					<PublicField ref="emailInput"
						v-model="email"
						:error="emailError"
						:label="t('proofing_gallery', 'Email (optional)')"
						name="email"
						type="email"
						autocomplete="email"
						inputmode="email" />
				</div>
				<p v-if="error && !joining" class="guest-dialog__error" role="alert">
					{{ error }}
				</p>
				<button class="guest-dialog__submit" type="submit" :disabled="joining">
					<span>{{ joining ? t('proofing_gallery', 'Saving…') : t('proofing_gallery', 'Continue') }}</span>
				</button>
			</form>
		</IonContent>
	</IonModal>
</template>

<style scoped>
.guest-dialog__title { padding-inline-end: 8px; font-size: 17px; }

.guest-dialog__title::part(content), .guest-dialog ion-title { white-space: normal; }

.guest-dialog { z-index: 100300 !important; --background: var(--gallery-surface); --border-radius: 16px; --height: min(452px, calc(100dvh - 24px)); --max-width: 480px; --width: calc(100% - 32px); }

:global(ion-modal.guest-dialog::part(content)) { box-shadow: 0 28px 80px rgb(0 0 0 / 56%); }

:global(ion-modal.guest-dialog .ion-page) { height: 100%; }

.guest-dialog ion-toolbar { --background: var(--gallery-surface); --border-color: var(--gallery-border); --color: var(--gallery-text); }

.guest-dialog ion-content { --background: var(--gallery-surface); --overflow: auto; }

.guest-dialog__form { display: grid; gap: 20px; padding: 22px; color: var(--gallery-text); }

.guest-dialog__form > p { margin: 0; color: var(--gallery-muted); line-height: 1.5; }

.guest-dialog__form > p.guest-dialog__error { color: color-mix(in srgb, #d93025 72%, var(--gallery-text, currentcolor)); font-weight: 600; }

.guest-dialog__fields { display: grid; gap: 14px; }

.guest-dialog button.guest-dialog__submit { display: grid; box-sizing: border-box; width: 100%; min-height: 48px; place-items: center; padding: 0 18px; border: 1px solid color-mix(in srgb, var(--gallery-accent) 74%, white); border-radius: 11px; background: var(--gallery-accent); color: var(--proofing-public-accent-contrast, #000); font: inherit; font-size: 15px; font-weight: 750; line-height: 1; cursor: pointer; transition: filter 120ms ease; }

.guest-dialog__submit:hover:not(:disabled) { filter: brightness(1.08); }

.guest-dialog__submit:focus-visible { outline: 3px solid color-mix(in srgb, var(--gallery-accent) 40%, white); outline-offset: 3px; }

.guest-dialog__submit:disabled { cursor: wait; opacity: .62; }

@media (max-width: 520px) { .guest-dialog { --height: min(452px, calc(100dvh - 20px)); --width: calc(100% - 20px); }.guest-dialog__form { gap: 18px; padding: 18px; } }

@media (max-height: 440px) { .guest-dialog__form { gap: 14px; padding-block: 16px; }.guest-dialog__fields { gap: 10px; } }
</style>
