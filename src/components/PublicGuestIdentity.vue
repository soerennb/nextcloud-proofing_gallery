<script setup lang="ts">
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '../l10n.ts'
import { generateUrl } from '@nextcloud/router'
import { alertController } from '@ionic/vue'
import { defineAsyncComponent } from 'vue'

import { useGuestUploads } from '../composables/useGuestUploads.ts'
import type { GuestIdentity } from '../publicTypes.ts'
import PublicUploadResult from './PublicUploadResult.vue'

const PublicUploadAction = defineAsyncComponent(() => import('./PublicUploadAction.vue'))
const props = defineProps<{
	guest: GuestIdentity
	token: string
	nonce: string
	privateFeedback: boolean
	allowUploads: boolean
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
}>()
const emit = defineEmits<{ deleted: [] }>()
const uploads = useGuestUploads({ token: props.token, nonce: () => props.nonce, request: props.request })

function endpoint(path: string): string {
	return generateUrl(`/apps/proofing_gallery/public/${props.token}/${path}`)
}

// The gallery's own dialog, not the browser's: it keeps the gallery's look and names both choices.
async function confirmDelete(): Promise<boolean> {
	const alert = await alertController.create({
		cssClass: 'proofing-public-overlay public-gallery-alert',
		header: t('proofing_gallery', 'Delete your review data?'),
		message: t('proofing_gallery', 'Your choices, comments and name are removed from this gallery. This cannot be undone.'),
		buttons: [
			{ text: t('proofing_gallery', 'Keep my data'), role: 'cancel' },
			{ text: t('proofing_gallery', 'Delete my data'), role: 'destructive' },
		],
	})
	await alert.present()
	const { role } = await alert.onDidDismiss()
	return role === 'destructive'
}

async function deleteData() {
	if (!await confirmDelete()) return
	try {
		const response = await props.request('privacy', { method: 'DELETE' }, false)
		if (!response.ok) {
			const payload = await response.json().catch(() => ({})) as { code?: string }
			if (response.status === 401 || payload.code === 'invalid_nonce') emit('deleted')
			throw new Error()
		}
		sessionStorage.removeItem(`proofing-gallery-nonce:${props.token}`)
		emit('deleted')
		showSuccess(t('proofing_gallery', 'Your review data was deleted.'))
	} catch {
		showError(t('proofing_gallery', 'Your review data could not be deleted.'))
	}
}
</script>

<template>
	<div class="guest-identity">
		<div>
			<span>{{ t('proofing_gallery', 'Reviewing as {name}', { name: guest.displayName }) }}</span>
			<small>{{ privateFeedback ? t('proofing_gallery', 'Your feedback is private') : t('proofing_gallery', 'Feedback is shared with reviewers') }}</small>
		</div>
		<div v-if="guest.kind !== 'user'" class="guest-identity__actions">
			<a :href="endpoint('privacy/export')">{{ t('proofing_gallery', 'Export my data') }}</a>
			<button type="button" @click="deleteData">
				{{ t('proofing_gallery', 'Delete my data') }}
			</button>
			<PublicUploadAction v-if="allowUploads"
				:uploading="uploads.uploading.value"
				:percent="uploads.percent.value"
				@files="uploads.upload" />
		</div>
		<PublicUploadResult v-if="allowUploads && !uploads.uploading.value"
			:failures="uploads.failures.value"
			:retryable="uploads.retryable.value.length"
			:total="uploads.total.value"
			:known="uploads.known.value"
			:declined="uploads.declined.value"
			@retry="uploads.retry" />
	</div>
</template>

<style scoped>
.guest-identity { display: flex; align-items: center; justify-content: space-between; gap: 18px; width: min(1020px, calc(100% - 36px)); margin: -28px auto 56px; padding: 12px 14px 12px 18px; border: .5px solid color-mix(in srgb, var(--gallery-text) 16%, transparent); border-radius: 18px; background: color-mix(in srgb, var(--gallery-surface) 86%, transparent); box-shadow: 0 14px 44px rgb(0 0 0 / 24%); backdrop-filter: blur(24px) saturate(140%); }

.guest-identity > div:first-child { display: grid; }

.guest-identity span { font-weight: 650; letter-spacing: -.01em; }

.guest-identity small { margin-top: 2px; color: var(--gallery-muted); font-size: 12px; }

.guest-identity__actions { display: flex; align-items: center; gap: 8px; }

.guest-identity__actions > a, .guest-identity__actions > button { display: inline-grid; min-height: 38px; place-items: center; padding: 7px 13px; border: 0; border-radius: 11px; background: var(--gallery-surface-raised); color: var(--gallery-text); font: inherit; font-size: 14px; font-weight: 600; letter-spacing: 0; text-decoration: none; cursor: pointer; }
@media (max-width: 640px) { .guest-identity { align-items: stretch; flex-direction: column; width: calc(100% - 24px); margin: 12px auto 24px; border-radius: 16px; }.guest-identity__actions { flex-wrap: wrap; }.guest-identity__actions > a, .guest-identity__actions > button { flex: 1 1 auto; } }
</style>
