<script setup lang="ts">
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import { IonButton, IonButtons, IonFooter, IonIcon, IonToolbar } from '@ionic/vue'
import { n, t } from '../l10n.ts'
import { cloudUploadOutline } from 'ionicons/icons'
import { defineAsyncComponent, ref, watch } from 'vue'

import type { GuestIdentity } from '../publicTypes.ts'

const PublicUploadAction = defineAsyncComponent(() => import('./PublicUploadAction.vue'))

const props = defineProps<{
	guest: GuestIdentity | null
	nonce: string
	token: string
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
}>()
const emit = defineEmits<{ identify: []; error: [message: string] }>()
const sentCount = ref(0)

// Naming yourself replaces "Send photos" with "Choose photos"; the focus follows to the new button
// instead of falling back to the page.
let identifying = false
function identify() {
	identifying = true
	emit('identify')
}
watch(() => !!(props.guest && props.nonce), async ready => {
	if (!ready || !identifying) return
	identifying = false
	for (let frame = 0; frame < 60; frame++) {
		await new Promise(resolve => requestAnimationFrame(resolve))
		const input = document.getElementById('proofing-gallery-upload')
		if (input && !document.querySelector('ion-modal.show-modal')) { input.focus(); return }
	}
})
</script>

<template>
	<IonFooter class="guest-upload-bar public-floating-bar">
		<IonToolbar>
			<div class="guest-upload-bar__summary" aria-live="polite">
				<strong>{{ t('proofing_gallery', 'Share your photos') }}</strong>
				<span v-if="sentCount" class="guest-upload-bar__sent">{{ n('proofing_gallery', '%n photo sent for review', '%n photos sent for review', sentCount) }}</span>
				<span v-else-if="guest && nonce">{{ t('proofing_gallery', 'Sending as {name} · the photographer reviews every upload', { name: guest.displayName }) }}</span>
				<span v-else>{{ t('proofing_gallery', 'The photographer reviews every upload before it appears') }}</span>
			</div>
			<IonButtons slot="end">
				<PublicUploadAction v-if="guest && nonce"
					primary
					:token="token"
					:nonce="nonce"
					:request="request"
					@sent="sentCount += $event"
					@error="emit('error', $event)" />
				<IonButton v-else
					class="guest-upload-bar__primary"
					fill="solid"
					shape="round"
					@click="identify">
					<IonIcon slot="start" :icon="cloudUploadOutline" aria-hidden="true" />
					{{ t('proofing_gallery', 'Send photos') }}
				</IonButton>
			</IonButtons>
		</IonToolbar>
	</IonFooter>
</template>

<style scoped>
.guest-upload-bar ion-toolbar { --min-height: 60px; --padding-start: 22px; --padding-end: 8px; }

.guest-upload-bar__summary { display: grid; gap: 2px; min-width: 0; }

.guest-upload-bar__summary strong { color: var(--ion-text-color); font-size: 15px; font-weight: 700; }

.guest-upload-bar__summary span { overflow: hidden; color: var(--gallery-muted, var(--ion-color-medium)); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }

.guest-upload-bar ion-button.guest-upload-bar__primary {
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
	text-transform: none;
	letter-spacing: 0;
}

.guest-upload-bar__summary span.guest-upload-bar__sent { color: var(--gallery-accent-readable, var(--ion-text-color)); font-weight: 650; }

@media (max-width: 420px) {
	.guest-upload-bar__summary span:not(.guest-upload-bar__sent) { display: none; }
}
</style>
