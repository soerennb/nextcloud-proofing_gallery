<script setup lang="ts">
import { confirmAction } from '../services/confirmAction.ts'
import GalleryHelpTopic from './GalleryHelpTopic.vue'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { n, t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import { onMounted, ref } from 'vue'
import ArchiveOutlineIcon from 'vue-material-design-icons/ArchiveOutline.vue'
import DeleteClockOutlineIcon from 'vue-material-design-icons/DeleteClockOutline.vue'
import DownloadOutlineIcon from 'vue-material-design-icons/DownloadOutline.vue'
import UndoIcon from 'vue-material-design-icons/Undo.vue'

import { cancelGalleryPurge, fetchGalleryPrivacy, galleryPrivacyExportUrl, scheduleGalleryPurge } from '../services/galleryApi.ts'
import type { GalleryPrivacyPreview } from '../services/galleryApi.ts'
import { formatDateTime } from '../domain/dateFormat.ts'

const props = defineProps<{ galleryId: number; archived?: boolean; canArchive?: boolean }>()
const emit = defineEmits<{ archive: [] }>()
const preview = ref<GalleryPrivacyPreview | null>(null)
const loading = ref(true)
const loadFailed = ref(false)
const labels = {
	feedback: t('proofing_gallery', 'Client feedback'),
	access: t('proofing_gallery', 'Access records'),
	operations: t('proofing_gallery', 'Delivery and upload records'),
	processing: t('proofing_gallery', 'Processing records'),
}
const working = ref(false)

async function load() {
	loading.value = true
	loadFailed.value = false
	try { preview.value = await fetchGalleryPrivacy(props.galleryId) } catch { loadFailed.value = true } finally { loading.value = false }
}

async function schedule() {
	if (!preview.value || !await confirmAction({
		name: t('proofing_gallery', 'Delete this gallery’s client data?'),
		message: n('proofing_gallery', 'Client feedback, selections and links are deleted permanently in %n day. Until then you can cancel. Nextcloud keeps the original files.', 'Client feedback, selections and links are deleted permanently in %n days. Until then you can cancel. Nextcloud keeps the original files.', preview.value.graceDays),
		confirmLabel: t('proofing_gallery', 'Schedule deletion'),
		destructive: true,
	})) return
	working.value = true
	try { await scheduleGalleryPurge(props.galleryId); await load(); showSuccess(t('proofing_gallery', 'Gallery data deletion scheduled.')) } catch { showError(t('proofing_gallery', 'Gallery data deletion could not be scheduled.')) } finally { working.value = false }
}

async function cancel() {
	if (!preview.value?.activeRequest) return
	working.value = true
	try { await cancelGalleryPurge(props.galleryId, preview.value.activeRequest.id); await load(); showSuccess(t('proofing_gallery', 'Scheduled deletion cancelled.')) } catch { showError(t('proofing_gallery', 'Scheduled deletion could not be cancelled.')) } finally { working.value = false }
}

onMounted(load)
</script>

<template>
	<section class="privacy-panel">
		<header><div><span>{{ t('proofing_gallery', 'Data lifecycle') }}</span><h3>{{ t('proofing_gallery', 'Export or remove gallery data') }}</h3></div><NcLoadingIcon v-if="loading" :size="22" /></header>
		<div v-if="loadFailed" role="alert">
			{{ t('proofing_gallery', 'Privacy status could not be loaded.') }}
			<NcButton @click="load">
				{{ t('proofing_gallery', 'Try again') }}
			</NcButton>
		</div>
		<template v-else-if="preview && !loading">
			<p>{{ t('proofing_gallery', 'The export is a machine-readable file with the gallery records, including client feedback, access, deliveries and uploads. Original media files are not included.') }}</p>
			<p>{{ t('proofing_gallery', 'Only Proofing Gallery records and app caches are removed. The source folder and every original Nextcloud file remain untouched.') }}</p>
			<div class="privacy-panel__counts">
				<span v-for="(count, category) in preview.categories" :key="category"><strong>{{ count }}</strong>{{ labels[category] }}</span>
			</div>
			<div v-if="preview.activeRequest" class="privacy-panel__scheduled">
				<div><strong>{{ t('proofing_gallery', 'Deletion scheduled') }}</strong><span>{{ formatDateTime(preview.activeRequest.executeAfter) }}</span></div>
				<NcButton variant="secondary" :disabled="working" @click="cancel">
					<template #icon>
						<UndoIcon :size="20" />
					</template>
					{{ t('proofing_gallery', 'Cancel deletion') }}
				</NcButton>
			</div>
			<GalleryHelpTopic topic="privacy" />
			<div class="privacy-panel__actions">
				<NcButton :href="galleryPrivacyExportUrl(galleryId)" variant="secondary">
					<template #icon>
						<DownloadOutlineIcon :size="20" />
					</template>
					{{ t('proofing_gallery', 'Export gallery data') }}
				</NcButton>
				<NcButton v-if="!preview.activeRequest && archived !== false"
					variant="error"
					:disabled="working"
					@click="schedule">
					<template #icon>
						<DeleteClockOutlineIcon :size="20" />
					</template>
					{{ t('proofing_gallery', 'Schedule data deletion') }}
				</NcButton>
			</div>
			<div v-if="archived === false" class="privacy-panel__locked">
				<p>{{ t('proofing_gallery', 'To delete client data, archive the gallery first. Its client links pause, so no new feedback arrives while the data is removed.') }}</p>
				<NcButton v-if="canArchive" variant="secondary" @click="emit('archive')">
					<template #icon>
						<ArchiveOutlineIcon :size="20" />
					</template>
					{{ t('proofing_gallery', 'Archive gallery') }}
				</NcButton>
			</div>
		</template>
	</section>
</template>

<style scoped>
.privacy-panel { display: grid; gap: 14px; margin-top: 22px; padding: 20px; border: 1px solid var(--color-border); border-radius: 8px; background: var(--studio-surface-raised, var(--color-background-hover)); }

.privacy-panel header, .privacy-panel__scheduled, .privacy-panel__actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }

.privacy-panel header span { color: var(--color-text-maxcontrast); font-size: 12px; font-weight: 700;  }

.privacy-panel h3, .privacy-panel p { margin: 0; }

.privacy-panel__counts { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }

.privacy-panel__counts span { display: grid; gap: 2px; padding: 10px; border-radius: 10px; background: var(--color-main-background); color: var(--color-text-maxcontrast); font-size: 12px; }

.privacy-panel__counts strong { color: var(--color-main-text); font-size: 18px; }

.privacy-panel__scheduled div { display: grid; }

.privacy-panel__locked { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 12px; border-top: 1px solid var(--studio-line, var(--color-border)); color: var(--studio-muted, var(--color-text-maxcontrast)); }

.privacy-panel__locked p { max-width: 62ch; }

.privacy-panel__locked :deep(.button-vue) { flex-shrink: 0; }
@media (max-width: 640px) { .privacy-panel__counts { grid-template-columns: repeat(2, 1fr); }.privacy-panel__scheduled, .privacy-panel__actions, .privacy-panel__locked { align-items: stretch; flex-direction: column; }.privacy-panel__actions :deep(.button-vue) { width: 100%; } }
</style>
