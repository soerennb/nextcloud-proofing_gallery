<script setup lang="ts">
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import { IonButton, IonButtons, IonFooter, IonIcon, IonToolbar } from '@ionic/vue'
import { n, t } from '../l10n.ts'
import { cloudUploadOutline } from 'ionicons/icons'
import { defineAsyncComponent, watch } from 'vue'

import { useGuestUploads } from '../composables/useGuestUploads.ts'
import type { GuestIdentity } from '../publicTypes.ts'
import PublicUploadResult from './PublicUploadResult.vue'

const PublicUploadAction = defineAsyncComponent(() => import('./PublicUploadAction.vue'))

const props = defineProps<{
	guest: GuestIdentity | null
	nonce: string
	token: string
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
}>()
const emit = defineEmits<{ identify: []; sent: [count: number] }>()
const { uploading, failures, retryable, declined, known, sentCount, total, finished, percent, upload, retry } = useGuestUploads({ token: props.token, nonce: () => props.nonce, request: props.request })
watch(sentCount, count => emit('sent', count))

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
		<PublicUploadResult v-if="!uploading"
			v-bind="{ failures, total, known, declined, retryable: retryable.length }"
			@retry="retry" />
		<IonToolbar>
			<div class="guest-upload-bar__summary" aria-live="polite">
				<strong>{{ t('proofing_gallery', 'Share your photos') }}</strong>
				<span v-if="uploading">{{ t('proofing_gallery', 'File {current} of {total}', { current: Math.min(finished + 1, total), total }) }}</span>
				<span v-else-if="sentCount" class="guest-upload-bar__sent">{{ n('proofing_gallery', '%n photo sent for review', '%n photos sent for review', sentCount) }}</span>
				<span v-else-if="guest && nonce">{{ t('proofing_gallery', 'Sending as {name} · the photographer reviews every upload', { name: guest.displayName }) }}</span>
				<span v-else>{{ t('proofing_gallery', 'The photographer reviews every upload before it appears') }}</span>
			</div>
			<IonButtons slot="end">
				<PublicUploadAction v-if="guest && nonce"
					primary
					:uploading="uploading"
					:percent="percent"
					@files="upload" />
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
.guest-upload-bar { flex-direction: column; align-items: center; }

.guest-upload-bar ion-toolbar { --min-height: 60px; --padding-start: 22px; --padding-end: 8px; }

.guest-upload-bar__summary { display: grid; gap: 2px; min-width: 0; }

.guest-upload-bar__summary strong { color: var(--ion-text-color); font-size: 15px; font-weight: 700; }

.guest-upload-bar__summary span { color: var(--gallery-muted, var(--ion-color-medium)); font-size: 13px; line-height: 1.3; text-wrap: pretty; white-space: normal; }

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
</style>
