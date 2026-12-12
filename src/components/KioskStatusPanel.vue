<script setup lang="ts">
import { showError } from '@nextcloud/dialogs'
import { t } from '../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import QRCode from 'qrcode'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { formatRelative } from '../domain/dateFormat.ts'
import { fetchKioskGallery, kioskConfiguration, photoBoothGuideUrl } from '../services/kioskApi.ts'
import type { KioskConnection, KioskStatus } from '../services/kioskApi.ts'

const props = defineProps<{ galleryId: number }>()
const connection = ref<(KioskConnection & { status: KioskStatus }) | null>(null)
const qr = ref('')
const failed = ref(false)
let timer: number | undefined

// The kiosk uploads while the owner watches, so the count refreshes on its own.
async function load() {
	try {
		const next = await fetchKioskGallery(props.galleryId)
		if (next.galleryUrl !== connection.value?.galleryUrl) qr.value = await QRCode.toDataURL(next.galleryUrl, { width: 320, margin: 2 })
		connection.value = next
		failed.value = false
	} catch {
		failed.value = true
	}
}
function download() {
	if (!connection.value) return
	const url = URL.createObjectURL(new Blob([JSON.stringify(kioskConfiguration(connection.value), null, 2)], { type: 'application/json' }))
	const anchor = document.createElement('a')
	anchor.href = url; anchor.download = `fotobox-${connection.value.eventId}.json`; anchor.click()
	URL.revokeObjectURL(url)
}
async function copy() {
	try { await navigator.clipboard.writeText(connection.value?.galleryUrl ?? '') } catch { showError(t('proofing_gallery', 'Copy failed. Use the download or select the link.')) }
}
onMounted(() => { void load(); timer = window.setInterval(load, 15000) })
onBeforeUnmount(() => window.clearInterval(timer))
</script>

<template>
	<section class="settings-section kiosk-status" aria-labelledby="kiosk-status-title">
		<div class="section-heading">
			<h2 id="kiosk-status-title">
				{{ t('proofing_gallery', 'Kiosk') }}
			</h2><p>{{ t('proofing_gallery', 'Connect the photo booth and follow its uploads.') }} <a :href="photoBoothGuideUrl" target="_blank" rel="noopener">{{ t('proofing_gallery', 'Step-by-step guide for the event') }}</a></p>
		</div>
		<p v-if="failed && !connection" role="alert">
			{{ t('proofing_gallery', 'The kiosk status could not be loaded.') }}
		</p>
		<div v-else-if="connection" class="kiosk-status__body">
			<img v-if="qr"
				class="kiosk-status__qr"
				:src="qr"
				:alt="t('proofing_gallery', 'QR code for the gallery link')">
			<div class="kiosk-status__details">
				<dl class="gallery-facts" aria-live="polite">
					<div><dt>{{ t('proofing_gallery', 'Connection') }}</dt><dd>{{ connection.status.state === 'ready' ? t('proofing_gallery', 'Ready for uploads') : t('proofing_gallery', 'Setting up') }}</dd></div>
					<div><dt>{{ t('proofing_gallery', 'Photos from the kiosk') }}</dt><dd>{{ connection.status.photos }}</dd></div>
					<div><dt>{{ t('proofing_gallery', 'Last upload') }}</dt><dd>{{ connection.status.lastStoredAt ? formatRelative(connection.status.lastStoredAt) : t('proofing_gallery', 'No photos yet') }}</dd></div>
				</dl>
				<p class="kiosk-status__link">
					<a :href="connection.galleryUrl" target="_blank" rel="noopener">{{ connection.galleryUrl }}</a>
				</p>
				<div class="kiosk-status__actions">
					<NcButton variant="primary" @click="download">
						{{ t('proofing_gallery', 'Download configuration') }}
					</NcButton>
					<NcButton @click="copy">
						{{ t('proofing_gallery', 'Copy link') }}
					</NcButton>
				</div>
				<p class="kiosk-status__hint">
					{{ t('proofing_gallery', 'Configure the Nextcloud account and app password separately in the kiosk.') }}
				</p>
			</div>
		</div>
	</section>
</template>

<style scoped>
.kiosk-status__body { display: flex; flex-wrap: wrap; align-items: start; gap: 20px; }

.kiosk-status__qr { inline-size: 160px; block-size: 160px; border-radius: 8px; background: #fff; }

.kiosk-status__details { display: grid; min-inline-size: 0; flex: 1 1 260px; gap: 12px; }

.kiosk-status__link { margin: 0; overflow-wrap: anywhere; }

.kiosk-status__actions { display: flex; flex-wrap: wrap; gap: 8px; }

.kiosk-status__hint { margin: 0; color: var(--color-text-maxcontrast); }
</style>
