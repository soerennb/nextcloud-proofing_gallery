<script setup lang="ts">
import { t } from '../l10n.ts'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import { nextTick, ref, watch } from 'vue'

import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { Gallery } from '../types.ts'
import GallerySortSettings from './GallerySortSettings.vue'

/**
 * Which photos clients see and in which order. This is content, not design,
 * so it lives beside the photos instead of in the Design tab.
 */
defineProps<{ gallery: Gallery }>()
const settings = defineModel<GallerySettings>('settings', { required: true })
const open = defineModel<boolean>('open', { default: false })
const panel = ref<HTMLDetailsElement | null>(null)

async function focusOrder() {
	await nextTick()
	panel.value?.scrollIntoView({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
	panel.value?.querySelector<HTMLElement>('select, input')?.focus({ preventScroll: true })
}
watch(open, value => { if (value) void focusOrder() })
function showOrder() {
	if (open.value) void focusOrder()
	else open.value = true
}
defineExpose({ showOrder })
</script>

<template>
	<details ref="panel"
		class="client-view studio-disclosure"
		:open="open"
		@toggle="open = ($event.target as HTMLDetailsElement).open">
		<summary>
			<span>
				<strong>{{ t('proofing_gallery', 'What clients see') }}</strong>
				<small>{{ t('proofing_gallery', 'Order, grouping and hidden photos for client links.') }}</small>
			</span>
		</summary>
		<div class="client-view__body">
			<GallerySortSettings v-model="settings.navigation" :collection="gallery.sourceType === 'collection'" />
			<div class="settings-subsection">
				<h3>{{ t('proofing_gallery', 'Folders and grouping') }}</h3>
				<label class="studio-field">
					<span class="studio-field__label">{{ t('proofing_gallery', 'Group media') }}</span>
					<select v-model="settings.navigation.groupBy" name="groupBy">
						<option value="none">{{ t('proofing_gallery', 'No grouping') }}</option>
						<option value="type">{{ t('proofing_gallery', 'By file type') }}</option>
						<option value="folder">{{ t('proofing_gallery', 'By folder') }}</option>
					</select>
				</label>
				<label v-if="gallery.sourceType === 'folder' && settings.navigation.groupBy === 'folder'" class="studio-field">
					<span class="studio-field__label">{{ t('proofing_gallery', 'Folder grouping depth') }}</span>
					<select v-model.number="settings.navigation.groupDepth" name="groupDepth">
						<option v-for="depth in 8" :key="depth" :value="depth">{{ depth }}</option>
					</select>
				</label>
				<NcCheckboxRadioSwitch v-if="gallery.sourceType === 'folder'" v-model="settings.navigation.folders" type="switch">
					{{ t('proofing_gallery', 'Let clients browse subfolders') }}
				</NcCheckboxRadioSwitch>
				<NcCheckboxRadioSwitch v-if="gallery.sourceType === 'folder'" v-model="settings.navigation.recursive" type="switch">
					{{ t('proofing_gallery', 'Show media from every subfolder in one continuous gallery') }}
				</NcCheckboxRadioSwitch>
			</div>
			<div class="settings-subsection">
				<h3>{{ t('proofing_gallery', 'Hidden photos') }}</h3>
				<NcCheckboxRadioSwitch v-model="settings.security.hideRejectedInPresentation" type="switch">
					{{ t('proofing_gallery', 'Hide photos rejected while culling') }}
				</NcCheckboxRadioSwitch>
				<p class="studio-field__help">
					{{ t('proofing_gallery', 'Rejected photos stay in your folder but clients cannot open, preview or download them.') }}
				</p>
			</div>
		</div>
	</details>
</template>

<style scoped>
.client-view { margin-bottom: 18px; padding: 4px 16px; border: 1px solid var(--studio-line); border-radius: var(--studio-radius); background: var(--studio-surface); }

.client-view > summary { min-height: 56px; }

.client-view > summary > span { display: grid; gap: 2px; }

.client-view small { color: var(--studio-muted); font-size: 13px; }

.client-view__body { display: grid; gap: 4px; padding-bottom: 16px; }

.client-view__body .studio-field { max-width: 320px; }

.client-view__body select { min-height: 40px; padding: 0 10px; border: 1px solid var(--studio-line-strong); border-radius: 10px; background: var(--studio-surface); color: var(--studio-ink); }
</style>
