<script setup lang="ts">
import { confirmAction } from '../services/confirmAction.ts'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import { computed, onMounted, ref } from 'vue'

import { createLivePushCredential, fetchLivePush, revokeLivePushCredential, rotateLivePushCredential } from '../services/galleryApi.ts'
import type { LivePushCredential, LivePushOverview } from '../types.ts'

const props = defineProps<{ galleryId: number }>()
const overview = ref<LivePushOverview | null>(null)
const loading = ref(true)
const working = ref(false)
const label = ref('Camera')
const path = ref('')
const revealed = ref<LivePushCredential | null>(null)
const activeItems = computed(() => overview.value?.items.filter(item => item.revokedAt === null) ?? [])

onMounted(load)

async function load() {
	loading.value = true
	try {
		overview.value = await fetchLivePush(props.galleryId)
	} catch {
		showError(t('proofing_gallery', 'Camera upload settings could not be loaded.'))
	} finally { loading.value = false }
}

async function createCredential() {
	if (!label.value.trim() || working.value) return
	working.value = true
	try {
		revealed.value = await createLivePushCredential(props.galleryId, label.value.trim(), path.value.trim())
		showSuccess(t('proofing_gallery', 'Camera connection created. Save the access token now; it is shown only once.'))
		await load()
	} catch { showError(t('proofing_gallery', 'The camera connection could not be created.')) } finally { working.value = false }
}

async function rotate(item: LivePushCredential) {
	if (!await confirmAction({
		name: t('proofing_gallery', 'Create a new camera access token?'),
		message: t('proofing_gallery', 'The current access token stops working immediately. Enter the new one in the camera before the next upload.'),
		confirmLabel: t('proofing_gallery', 'Create new access token'),
		destructive: true,
	})) return
	working.value = true
	try {
		revealed.value = await rotateLivePushCredential(props.galleryId, item.id)
		showSuccess(t('proofing_gallery', 'Credential rotated. Save the new access token now.'))
		await load()
	} catch { showError(t('proofing_gallery', 'Credential could not be rotated.')) } finally { working.value = false }
}

async function revoke(item: LivePushCredential) {
	if (!await confirmAction({
		name: t('proofing_gallery', 'Disconnect this camera?'),
		message: t('proofing_gallery', 'Uploads from this camera stop immediately. Photos that were already uploaded stay in the gallery.'),
		confirmLabel: t('proofing_gallery', 'Disconnect camera'),
		destructive: true,
	})) return
	working.value = true
	try {
		await revokeLivePushCredential(props.galleryId, item.id)
		revealed.value = null
		showSuccess(t('proofing_gallery', 'Camera disconnected.'))
		await load()
	} catch { showError(t('proofing_gallery', 'Credential could not be revoked.')) } finally { working.value = false }
}

async function copyCredentials() {
	if (!overview.value || !revealed.value?.token) return
	const endpoint = new URL(overview.value.connection.endpointPath, window.location.origin).toString()
	await navigator.clipboard.writeText([
		`Endpoint: ${endpoint}?filename=<file name>`,
		'Method: HTTPS PUT, request body = file',
		`Header: Authorization: Bearer ${revealed.value.token}`,
	].join('\n'))
	showSuccess(t('proofing_gallery', 'Camera credentials copied.'))
}

function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`
	if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KiB`
	return `${(bytes / 1048576).toFixed(1)} MiB`
}
</script>

<template>
	<section class="live-push" aria-labelledby="live-push-title">
		<header>
			<div>
				<h3 id="live-push-title">
					{{ t('proofing_gallery', 'Camera uploads') }}
				</h3>
			</div>
			<span v-if="overview" class="live-push__state" :data-enabled="overview.connection.enabled">{{ overview.connection.enabled ? t('proofing_gallery', 'Ready') : t('proofing_gallery', 'Disabled by administrator') }}</span>
		</header>
		<NcLoadingIcon v-if="loading" :size="28" />
		<template v-else-if="overview">
			<p v-if="!overview.connection.enabled" class="live-push__notice">
				{{ t('proofing_gallery', 'Ask an administrator to turn on secure camera uploads before creating camera credentials.') }}
			</p>
			<template v-else>
				<!-- The task comes first; the protocol is for whoever configures the camera or its app. -->
				<ol class="live-push__steps">
					<li>{{ t('proofing_gallery', 'Name the camera, for example “Second shooter”.') }}</li>
					<li>{{ t('proofing_gallery', 'Create its access and copy the camera setup. The access only uploads into this gallery.') }}</li>
					<li>{{ t('proofing_gallery', 'Enter the setup in the camera or its upload app. New photos appear in the gallery as they arrive.') }}</li>
				</ol>
				<div v-if="revealed?.token" class="live-push__secret" role="status">
					<div><strong>{{ t('proofing_gallery', 'Save this access token now') }}</strong><span>{{ t('proofing_gallery', 'It is shown once and cannot be recovered.') }}</span></div>
					<code>{{ revealed.token }}</code>
					<NcButton variant="primary" @click="copyCredentials">
						{{ t('proofing_gallery', 'Copy camera setup') }}
					</NcButton>
				</div>
				<form class="live-push__create" @submit.prevent="createCredential">
					<label class="studio-field">
						<span class="studio-field__label">{{ t('proofing_gallery', 'Camera name') }}</span>
						<input v-model="label"
							name="cameraName"
							maxlength="80"
							required>
					</label>
					<label class="studio-field">
						<span class="studio-field__label">{{ t('proofing_gallery', 'Destination subfolder (optional)') }}</span>
						<input v-model="path"
							name="cameraPath"
							maxlength="500"
							aria-describedby="live-push-path-help">
					</label>
					<p id="live-push-path-help" class="live-push__help">
						{{ t('proofing_gallery', 'For example Live. Leave empty to upload into the gallery folder.') }}
					</p>
					<NcButton type="submit" variant="primary" :disabled="working || !label.trim()">
						{{ t('proofing_gallery', 'Create camera access') }}
					</NcButton>
				</form>
				<ul v-if="activeItems.length" class="live-push__list">
					<li v-for="item in activeItems" :key="item.id">
						<div><strong>{{ item.label }}</strong><code>{{ item.username }}</code><small>{{ t('proofing_gallery', '{count} uploads · {size}', { count: item.uploadCount, size: formatBytes(item.bytesReceived) }) }}</small></div><div>
							<NcButton variant="tertiary" :disabled="working" @click="rotate(item)">
								{{ t('proofing_gallery', 'Rotate') }}
							</NcButton><NcButton class="studio-button--danger"
								variant="tertiary"
								:disabled="working"
								@click="revoke(item)">
								{{ t('proofing_gallery', 'Revoke') }}
							</NcButton>
						</div>
					</li>
				</ul>
				<p v-else class="live-push__notice">
					{{ t('proofing_gallery', 'No camera connected yet.') }}
				</p>
				<details class="live-push__technical studio-disclosure">
					<summary>{{ t('proofing_gallery', 'Technical details') }}</summary>
					<div class="live-push__connection">
						<span><small>{{ t('proofing_gallery', 'Ingress') }}</small><strong>{{ overview.connection.endpointPath }}</strong></span><span><small>{{ t('proofing_gallery', 'Protocol') }}</small><strong>{{ t('proofing_gallery', 'HTTPS PUT') }}</strong></span><span><small>{{ t('proofing_gallery', 'Sign-in') }}</small><strong>{{ t('proofing_gallery', 'Bearer token') }}</strong></span><span><small>{{ t('proofing_gallery', 'Access') }}</small><strong>{{ t('proofing_gallery', 'Upload only') }}</strong></span>
					</div>
				</details>
			</template>
		</template>
	</section>
</template>

<style scoped>
.live-push { display: grid; gap: 18px; padding: 20px; border: 1px solid var(--color-border); border-radius: 8px; background: var(--studio-surface-raised, var(--color-background-hover)); }

.live-push header, .live-push__connection, .live-push__create, .live-push__list li, .live-push__secret { display: flex; align-items: center; gap: 14px; }

.live-push header { justify-content: space-between; }

.live-push h3 { margin: 2px 0 0; font-size: 20px; }

.live-push small { color: var(--color-text-maxcontrast); font-size: 12px; }

.live-push__state { padding: 5px 10px; border-radius: 999px; background: var(--color-background-dark); font-size: 12px; font-weight: 700; }

.live-push__state[data-enabled="true"] { background: color-mix(in srgb, var(--studio-success) 14%, var(--color-main-background)); color: var(--color-main-text); box-shadow: inset 0 0 0 1px color-mix(in srgb, #20a66a 55%, transparent); }

.live-push__connection { flex-wrap: wrap; padding-top: 10px; }

.live-push .live-push__create { align-items: flex-end; }

.live-push__steps { display: grid; gap: 6px; margin: 0; padding-inline-start: 22px; color: var(--studio-muted, var(--color-text-maxcontrast)); line-height: 1.5; }

.live-push__steps li { list-style: decimal; }

.live-push__technical summary { padding: 6px 0; font-weight: 600; cursor: pointer; }

.live-push__connection span { display: grid; min-width: 140px; gap: 2px; }

.live-push__secret { align-items: stretch; flex-wrap: wrap; padding: 16px; border-radius: var(--studio-radius); background: var(--studio-code); color: var(--studio-code-ink); }

.live-push__secret div { display: grid; flex: 1 1 220px; }

.live-push__secret code { align-self: center; padding: 7px 9px; border-radius: var(--studio-radius-small); background: color-mix(in srgb, var(--studio-code-ink) 9%, transparent); overflow-wrap: anywhere; }

.live-push__create { align-items: end; flex-wrap: wrap; }

.live-push__create > * { flex: 1 1 180px; }

.live-push__create > :last-child { flex: 0 0 auto; }

/* Both fields share the label-above pattern; the help sits under the row, so the button lines up with the inputs. */
.live-push__create input { box-sizing: border-box; width: 100%; min-height: 40px; margin: 0; }

.live-push__create > .live-push__help { flex: 1 0 100%; margin: -6px 0 0; color: var(--studio-muted); font-size: 13px; }

@media (min-width: 701px) { .live-push__create > .live-push__help { order: 1; } }

.live-push__list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }

.live-push__list li { justify-content: space-between; padding: 12px 0; border-top: 1px solid var(--color-border); }

.live-push__list li > div:first-child { display: grid; gap: 2px; }

.live-push__list li > div:last-child { display: flex; }

.live-push__notice { margin: 0; color: var(--color-text-maxcontrast); }
@media (max-width: 600px) { .live-push { padding: 16px; } .live-push header, .live-push__list li { align-items: flex-start; flex-direction: column; } .live-push__list li > div:last-child { align-self: stretch; justify-content: flex-end; } }
</style>
