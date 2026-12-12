<script setup lang="ts">
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonModal, IonTitle, IonToolbar } from '@ionic/vue'
import { t } from '../l10n.ts'
import { closeOutline } from 'ionicons/icons'

import type { GuestIdentity, PublicReviewState } from '../publicTypes.ts'
import PublicGuestIdentity from './PublicGuestIdentity.vue'
import PublicReviewBar from './PublicReviewBar.vue'

defineProps<{
	open: boolean
	mobile: boolean
	guest: GuestIdentity | null
	review: PublicReviewState
	nonce: string
	token: string
	privateFeedback: boolean
	allowUploads: boolean
	dialogOpen: boolean
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
}>()

const emit = defineEmits<{
	dismiss: []
	identify: []
	deleted: []
	updated: [state: PublicReviewState]
	error: [message: string]
}>()
</script>

<template>
	<IonModal :is-open="open"
		class="proofing-public-overlay collaboration-sheet"
		:initial-breakpoint="mobile ? 0.72 : 1"
		:breakpoints="mobile ? [0, 0.45, 0.72, 1] : [0, 1]"
		:handle="mobile"
		@did-dismiss="emit('dismiss')">
		<IonHeader>
			<IonToolbar>
				<IonTitle>{{ t('proofing_gallery', 'Your feedback') }}</IonTitle>
				<IonButtons slot="end">
					<IonButton :aria-label="t('proofing_gallery', 'Close')" @click="emit('dismiss')">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="closeOutline" />
					</IonButton>
				</IonButtons>
			</IonToolbar>
		</IonHeader>
		<IonContent class="ion-padding">
			<p class="collaboration-sheet__intro">
				{{ t('proofing_gallery', 'This shows the name your likes, picks and comments carry. You can export your feedback or delete it here.') }}
			</p>
			<p v-if="allowUploads && guest?.kind === 'user'">
				{{ t('proofing_gallery', 'Uploads require a guest session. Open this link in a private browser window to upload files.') }}
			</p>
			<PublicGuestIdentity v-if="guest"
				:guest="guest"
				:token="token"
				:nonce="nonce"
				:private-feedback="privateFeedback"
				:allow-uploads="allowUploads && guest.kind !== 'user'"
				:request="request"
				@deleted="emit('deleted')"
				@error="emit('error', $event)" />
			<IonButton v-else
				expand="block"
				class="collaboration-sheet__identify"
				@click="emit('identify')">
				{{ t('proofing_gallery', 'Give feedback') }}
			</IonButton>
			<PublicReviewBar v-if="review.enabled"
				:review="review"
				:guest="Boolean(guest)"
				:nonce="nonce"
				:dialog-open="dialogOpen"
				:request="request"
				@identify="emit('identify')"
				@updated="emit('updated', $event)"
				@error="emit('error', $event)" />
		</IonContent>
	</IonModal>
</template>

<style scoped>
.collaboration-sheet__intro { margin: 0 0 14px; color: var(--proofing-overlay-muted, currentcolor); line-height: 1.45; }

.collaboration-sheet { --width: min(calc(100% - 32px), 640px); --height: min(76dvh, 680px); --border-radius: 16px; }

.collaboration-sheet :deep(.guest-identity),
.collaboration-sheet :deep(.public-review-bar) { position: static; width: 100%; margin: 0 0 16px; box-shadow: none; }

.collaboration-sheet__identify { min-height: 48px; --border-radius: 11px; font-size: 15px; font-weight: 700; text-transform: none; letter-spacing: normal; }

@media (max-width: 520px) {
	.collaboration-sheet { --width: 100%; --height: min(76dvh, 680px); --border-radius: 18px 18px 0 0; }
}
</style>
