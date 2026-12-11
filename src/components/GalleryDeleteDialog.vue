<script setup lang="ts">
import { showError, showSuccess } from '@nextcloud/dialogs'
import { n, t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { computed, onMounted, ref } from 'vue'

import { formatDateTime } from '../domain/dateFormat.ts'
import { formatFileSize } from '../domain/publicGalleryMedia.ts'
import { fetchGalleryPrivacy, scheduleGalleryPurge } from '../services/galleryPrivacyApi.ts'
import type { GalleryPrivacyPreview, GalleryPurgeRequest, GallerySourceFolderReason } from '../services/galleryPrivacyApi.ts'

/**
 * Permanent deletion of an archived gallery: after the grace period or now, and
 * optionally with its source folder, which goes to the owner's Nextcloud trash.
 * Deleting now or deleting files asks for the gallery title, so neither happens by a stray click.
 */
const props = defineProps<{ galleryId: number }>()
const emit = defineEmits<{ close: [request: GalleryPurgeRequest | null] }>()

const preview = ref<GalleryPrivacyPreview | null>(null)
const loading = ref(true)
const loadFailed = ref(false)
const busy = ref(false)
const timing = ref<'scheduled' | 'now'>('scheduled')
const deleteSource = ref(false)
const typedTitle = ref('')

const sourceReasons: Record<GallerySourceFolderReason, string> = {
	not_folder: t('proofing_gallery', 'This gallery shows a collection, not a folder of its own.'),
	missing: t('proofing_gallery', 'The source folder no longer exists or cannot be opened.'),
	not_owned: t('proofing_gallery', 'The source folder was shared with you; only its owner can delete it.'),
	protected: t('proofing_gallery', 'The source folder is your home folder, a mounted storage or cannot be deleted.'),
	in_use: t('proofing_gallery', 'Another gallery or collection uses this folder, a folder inside it or a parent folder.'),
	no_trash: t('proofing_gallery', 'The Nextcloud trash is disabled, so a deleted folder could not be restored.'),
}

const needsTitle = computed(() => timing.value === 'now' || deleteSource.value)
const titleMatches = computed(() => typedTitle.value.trim() === (preview.value?.title ?? '').trim())
const canConfirm = computed(() => preview.value !== null && !preview.value.activeRequest && !busy.value && (!needsTitle.value || titleMatches.value))
const sourceHint = computed(() => {
	const source = preview.value?.source
	if (!source || source.available) return ''
	return source.reason ? sourceReasons[source.reason] : ''
})
const confirmLabel = computed(() => timing.value === 'now'
	? t('proofing_gallery', 'Delete now')
	: t('proofing_gallery', 'Schedule deletion'))

async function load() {
	loading.value = true
	loadFailed.value = false
	try {
		preview.value = await fetchGalleryPrivacy(props.galleryId)
	} catch {
		loadFailed.value = true
	} finally {
		loading.value = false
	}
}

async function confirm() {
	if (!canConfirm.value) return
	busy.value = true
	try {
		const request = await scheduleGalleryPurge(props.galleryId, { immediate: timing.value === 'now', deleteSource: deleteSource.value })
		if (request.status === 'completed') showSuccess(t('proofing_gallery', 'Gallery deleted.'))
		else if (request.immediate) showSuccess(t('proofing_gallery', 'Gallery is being deleted. Large galleries finish in the background.'))
		else showSuccess(t('proofing_gallery', 'Deletion scheduled for {date}.', { date: formatDateTime(request.executeAfter) }))
		emit('close', request)
	} catch {
		showError(t('proofing_gallery', 'The gallery could not be deleted. Reload and try again.'))
		busy.value = false
	}
}

onMounted(load)
</script>

<template>
	<NcDialog
		:open="true"
		:name="preview ? t('proofing_gallery', 'Delete “{title}” permanently', { title: { value: preview.title, escape: false } }) : t('proofing_gallery', 'Delete gallery permanently')"
		size="normal"
		is-form
		:no-close="busy"
		@submit="confirm"
		@update:open="open => { if (!open && !busy) emit('close', null) }">
		<div class="gallery-delete" @keydown.esc.prevent="!busy && emit('close', null)">
			<p v-if="loading" role="status">
				{{ t('proofing_gallery', 'Loading…') }}
			</p>
			<div v-else-if="loadFailed" role="alert" class="gallery-delete__failed">
				<p>{{ t('proofing_gallery', 'The gallery could not be checked before deleting it.') }}</p>
				<NcButton @click="load">
					{{ t('proofing_gallery', 'Try again') }}
				</NcButton>
			</div>
			<template v-else-if="preview">
				<p v-if="preview.activeRequest" role="status">
					{{ t('proofing_gallery', 'Deletion is already scheduled for {date}. You can cancel it under Privacy.', { date: formatDateTime(preview.activeRequest.executeAfter) }) }}
				</p>
				<template v-else>
					<p class="gallery-delete__lead">
						{{ n('proofing_gallery', 'Client feedback, selections, links, upload records and cached previews of this gallery are removed: %n record in total. This cannot be undone.', 'Client feedback, selections, links, upload records and cached previews of this gallery are removed: %n records in total. This cannot be undone.', preview.totalAppRows) }}
					</p>

					<fieldset class="gallery-delete__group">
						<legend>{{ t('proofing_gallery', 'When') }}</legend>
						<NcCheckboxRadioSwitch v-model="timing"
							type="radio"
							value="scheduled"
							name="gallery-delete-timing">
							{{ n('proofing_gallery', 'In %n day – you can cancel until then', 'In %n days – you can cancel until then', preview.graceDays) }}
						</NcCheckboxRadioSwitch>
						<NcCheckboxRadioSwitch v-model="timing"
							type="radio"
							value="now"
							name="gallery-delete-timing">
							{{ t('proofing_gallery', 'Now – cannot be cancelled') }}
						</NcCheckboxRadioSwitch>
					</fieldset>

					<fieldset class="gallery-delete__group">
						<legend>{{ t('proofing_gallery', 'Photos and videos') }}</legend>
						<NcCheckboxRadioSwitch v-model="deleteSource" :disabled="!preview.source.available">
							<template v-if="preview.source.available">
								{{ t('proofing_gallery', 'Also move the folder {path} ({size}) to the Nextcloud trash', { path: { value: preview.source.path ?? '', escape: false }, size: formatFileSize(preview.source.bytes) }) }}
							</template>
							<template v-else>
								{{ t('proofing_gallery', 'Also move the source folder to the Nextcloud trash') }}
							</template>
						</NcCheckboxRadioSwitch>
						<p class="gallery-delete__hint">
							{{ sourceHint || (deleteSource
								? t('proofing_gallery', 'The folder stays restorable from the trash until Nextcloud empties it.')
								: t('proofing_gallery', 'Without this option every original file stays in Nextcloud.')) }}
						</p>
					</fieldset>

					<NcTextField v-if="needsTitle"
						v-model="typedTitle"
						:label="t('proofing_gallery', 'Type the gallery title to confirm')"
						:placeholder="preview.title"
						:error="typedTitle !== '' && !titleMatches"
						autocomplete="off" />
				</template>
			</template>
		</div>
		<template #actions>
			<NcButton variant="tertiary" :disabled="busy" @click="emit('close', null)">
				{{ t('proofing_gallery', 'Cancel') }}
			</NcButton>
			<NcButton v-if="preview && !preview.activeRequest"
				variant="error"
				type="submit"
				:disabled="!canConfirm">
				{{ confirmLabel }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style scoped>
.gallery-delete {
	display: grid;
	gap: 16px;
	padding-block-end: 4px;
}

.gallery-delete p {
	margin: 0;
	max-width: 62ch;
}

.gallery-delete__group {
	display: grid;
	gap: 4px;
	margin: 0;
	padding: 0;
	border: 0;
}

.gallery-delete__group legend {
	margin-block-end: 4px;
	font-weight: 600;
}

.gallery-delete__hint {
	color: var(--color-text-maxcontrast);
	font-size: 0.92em;
}

.gallery-delete__failed {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: 12px;
}
</style>
