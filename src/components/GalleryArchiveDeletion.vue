<script setup lang="ts">
import { showError, showSuccess } from '@nextcloud/dialogs'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { computed, onMounted, ref } from 'vue'

import GalleryDeleteDialog from './GalleryDeleteDialog.vue'
import { n, t } from '../l10n.ts'
import { fetchGalleryPrivacy, scheduleGalleryPurge } from '../services/galleryPrivacyApi.ts'
import type { GalleryPrivacyPreview, GalleryPurgeRequest, ScheduledDeletion } from '../services/galleryPrivacyApi.ts'

/**
 * Permanent deletion from the archive: one gallery gets the full dialog, several share one
 * decision on timing and folders. Folders go to the trash only where the server allows it.
 * Emits the ids that are gone from the archive (deleted now), so the list can drop them, and
 * the deletions it scheduled, so the archive can show their date.
 */
const props = defineProps<{ galleries: Array<{ id: number; title: string }> }>()
const emit = defineEmits<{ close: [removedIds: number[], scheduled: ScheduledDeletion[]] }>()

const previews = ref<Map<number, GalleryPrivacyPreview>>(new Map())
const loading = ref(props.galleries.length > 1)
const busy = ref(false)
const timing = ref<'scheduled' | 'now'>('scheduled')
const deleteSources = ref(false)
const typedCount = ref('')
const VISIBLE_TITLES = 5

const deletable = computed(() => props.galleries.filter(gallery => {
	const preview = previews.value.get(gallery.id)
	return preview !== undefined && preview.activeRequest === null
}))
const unavailable = computed(() => props.galleries.length - deletable.value.length)
const movableFolders = computed(() => deletable.value.filter(gallery => previews.value.get(gallery.id)?.source.available).length)
const totalRecords = computed(() => deletable.value.reduce((sum, gallery) => sum + (previews.value.get(gallery.id)?.totalAppRows ?? 0), 0))
const needsCount = computed(() => timing.value === 'now' || deleteSources.value)
const canConfirm = computed(() => !busy.value && deletable.value.length > 0 && (!needsCount.value || typedCount.value.trim() === String(deletable.value.length)))

function onSingleClosed(request: GalleryPurgeRequest | null) {
	const galleryId = props.galleries[0].id
	if (request === null) emit('close', [], [])
	else if (request.immediate) emit('close', [galleryId], [])
	else emit('close', [], [{ galleryId, request }])
}

async function load() {
	const results = await Promise.allSettled(props.galleries.map(gallery => fetchGalleryPrivacy(gallery.id)))
	const loaded = new Map<number, GalleryPrivacyPreview>()
	results.forEach((result, index) => { if (result.status === 'fulfilled') loaded.set(props.galleries[index].id, result.value) })
	previews.value = loaded
	loading.value = false
}

async function confirm() {
	if (!canConfirm.value) return
	busy.value = true
	const immediate = timing.value === 'now'
	const queue = [...deletable.value]
	const removed: number[] = []
	const scheduled: ScheduledDeletion[] = []
	let failed = 0
	// Two at a time: an immediate deletion works up to a few seconds in its request.
	await Promise.all([0, 1].map(async () => {
		for (let gallery = queue.shift(); gallery; gallery = queue.shift()) {
			const deleteSource = deleteSources.value && previews.value.get(gallery.id)?.source.available === true
			try {
				const request = await scheduleGalleryPurge(gallery.id, { immediate, deleteSource })
				if (immediate) removed.push(gallery.id)
				else scheduled.push({ galleryId: gallery.id, request })
			} catch {
				failed++
			}
		}
	}))
	const done = deletable.value.length - failed
	if (done > 0) {
		showSuccess(immediate
			? n('proofing_gallery', '%n gallery deleted.', '%n galleries deleted.', done)
			: n('proofing_gallery', 'Deletion of %n gallery scheduled.', 'Deletion of %n galleries scheduled.', done))
	}
	if (failed > 0) showError(n('proofing_gallery', '%n gallery could not be deleted.', '%n galleries could not be deleted.', failed))
	emit('close', removed, scheduled)
}

onMounted(() => { if (props.galleries.length > 1) void load() })
</script>

<template>
	<GalleryDeleteDialog v-if="galleries.length === 1" :gallery-id="galleries[0].id" @close="onSingleClosed" />
	<NcDialog v-else
		:open="true"
		:name="n('proofing_gallery', 'Delete %n gallery permanently', 'Delete %n galleries permanently', galleries.length)"
		size="normal"
		is-form
		:no-close="busy"
		@submit="confirm"
		@update:open="open => { if (!open && !busy) emit('close', [], []) }">
		<div class="bulk-delete" @keydown.esc.prevent="!busy && emit('close', [], [])">
			<p v-if="loading" role="status">
				{{ t('proofing_gallery', 'Loading…') }}
			</p>
			<template v-else>
				<ul class="bulk-delete__titles">
					<li v-for="gallery in deletable.slice(0, VISIBLE_TITLES)" :key="gallery.id">
						{{ gallery.title }}
					</li>
					<li v-if="deletable.length > VISIBLE_TITLES">
						{{ n('proofing_gallery', 'and %n more', 'and %n more', deletable.length - VISIBLE_TITLES) }}
					</li>
				</ul>
				<p v-if="unavailable > 0" class="bulk-delete__hint">
					{{ n('proofing_gallery', '%n gallery is skipped: its deletion is already scheduled or it could not be checked.', '%n galleries are skipped: their deletion is already scheduled or they could not be checked.', unavailable) }}
				</p>
				<p>
					{{ n('proofing_gallery', 'Client feedback, selections, links, upload records and cached previews are removed: %n record in total. This cannot be undone.', 'Client feedback, selections, links, upload records and cached previews are removed: %n records in total. This cannot be undone.', totalRecords) }}
				</p>

				<fieldset class="bulk-delete__group">
					<legend>{{ t('proofing_gallery', 'When') }}</legend>
					<NcCheckboxRadioSwitch v-model="timing"
						type="radio"
						value="scheduled"
						name="bulk-delete-timing">
						{{ n('proofing_gallery', 'In %n day – you can cancel until then', 'In %n days – you can cancel until then', 30) }}
					</NcCheckboxRadioSwitch>
					<NcCheckboxRadioSwitch v-model="timing"
						type="radio"
						value="now"
						name="bulk-delete-timing">
						{{ t('proofing_gallery', 'Now – cannot be cancelled') }}
					</NcCheckboxRadioSwitch>
				</fieldset>

				<fieldset class="bulk-delete__group">
					<legend>{{ t('proofing_gallery', 'Photos and videos') }}</legend>
					<NcCheckboxRadioSwitch v-model="deleteSources" :disabled="movableFolders === 0">
						{{ t('proofing_gallery', 'Also move source folders to the Nextcloud trash where possible') }}
					</NcCheckboxRadioSwitch>
					<p class="bulk-delete__hint">
						{{ t('proofing_gallery', '{movable} of {total} folders can be moved; the others and every collection keep their files in Nextcloud.', { movable: movableFolders, total: deletable.length }) }}
					</p>
				</fieldset>

				<NcTextField v-if="needsCount"
					v-model="typedCount"
					:label="t('proofing_gallery', 'Type the number of galleries ({count}) to confirm', { count: deletable.length })"
					inputmode="numeric"
					autocomplete="off" />
			</template>
		</div>
		<template #actions>
			<NcButton variant="tertiary" :disabled="busy" @click="emit('close', [], [])">
				{{ t('proofing_gallery', 'Cancel') }}
			</NcButton>
			<NcButton variant="error" type="submit" :disabled="!canConfirm">
				{{ timing === 'now' ? t('proofing_gallery', 'Delete now') : t('proofing_gallery', 'Schedule deletion') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style scoped>
.bulk-delete {
	display: grid;
	gap: 16px;
	padding-block-end: 4px;
}

.bulk-delete p {
	margin: 0;
	max-width: 62ch;
}

.bulk-delete__titles {
	margin: 0;
	padding-inline-start: 20px;
	list-style: disc;
}

.bulk-delete__group {
	display: grid;
	gap: 4px;
	margin: 0;
	padding: 0;
	border: 0;
}

.bulk-delete__group legend {
	margin-block-end: 4px;
	font-weight: 600;
}

.bulk-delete__hint {
	color: var(--color-text-maxcontrast);
	font-size: 0.92em;
}
</style>
