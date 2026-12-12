<script setup lang="ts">
import StudioTextField from '../StudioTextField.vue'
import { t } from '../../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import { computed } from 'vue'
import type { GallerySettings } from '../../domain/gallerySettings.ts'
import { galleryPhase } from '../../domain/galleryPhase.ts'
import type { Gallery } from '../../types.ts'

const props = defineProps<{
	gallery: Gallery
	presets: Array<{ id: number; name: string }>
	presetsLoading: boolean
	presetSaving: boolean
}>()
const emit = defineEmits<{ 'select-preset': []; 'apply-preset': []; 'save-preset': []; 'update-preset': []; 'remove-preset': [] }>()
const title = defineModel<string>('title', { required: true })
const settings = defineModel<GallerySettings>('settings', { required: true })
const selectedPresetId = defineModel<number | null>('selectedPresetId', { required: true })
const presetName = defineModel<string>('presetName', { required: true })
const withClient = computed(() => ['shared', 'responded'].includes(galleryPhase(props.gallery)))
</script>

<template>
	<section class="settings-section">
		<div class="section-heading">
			<h2>{{ t('proofing_gallery', 'General') }}</h2><p>{{ t('proofing_gallery', 'The title, interaction and language your clients see.') }}</p>
		</div>
		<StudioTextField v-if="gallery.permissions.canEdit"
			v-model="title"
			name="title"
			:label="t('proofing_gallery', 'Gallery title')" />
		<fieldset v-if="gallery.permissions.canEdit" class="mode-field">
			<legend>{{ t('proofing_gallery', 'Client interaction') }}</legend>
			<label><input v-model="settings.mode"
				name="galleryMode"
				type="radio"
				value="presentation"><span><strong>{{ t('proofing_gallery', 'View only') }}</strong><small>{{ t('proofing_gallery', 'Clients look at and download photos; no feedback tools.') }}</small></span></label>
			<label><input v-model="settings.mode"
				name="galleryMode"
				type="radio"
				value="collaboration"><span><strong>{{ t('proofing_gallery', 'With feedback') }}</strong><small>{{ t('proofing_gallery', 'Clients can like, choose, label and comment.') }}</small></span></label>
			<p v-if="withClient" class="mode-field__warning" role="note">
				{{ t('proofing_gallery', 'Clients already have this gallery. Changing this changes what they can do the next time they open it.') }}
			</p>
		</fieldset>
		<label v-if="gallery.permissions.canEdit" class="select-field"><span>{{ t('proofing_gallery', 'Client language') }}</span><select v-model="settings.publicLocale" name="publicLocale"><option value="auto">{{ t('proofing_gallery', 'Follow device') }}</option><option value="en">{{ t('proofing_gallery', 'English') }}</option><option value="de">{{ t('proofing_gallery', 'German') }}</option></select></label>

		<details v-if="gallery.permissions.role === 'owner'" class="preset-panel studio-disclosure">
			<summary role="button">
				<h3>{{ t('proofing_gallery', 'Reusable preset') }}</h3><p>{{ t('proofing_gallery', 'Apply saved design, access and feedback defaults without changing this gallery’s link or source.') }}</p>
			</summary>
			<label><span>{{ t('proofing_gallery', 'Saved preset') }}</span><select v-model="selectedPresetId"
				name="savedPreset"
				:disabled="presetsLoading || presetSaving"
				@change="emit('select-preset')"><option :value="null">{{ presetsLoading ? t('proofing_gallery', 'Loading…') : t('proofing_gallery', 'Choose a preset') }}</option><option v-for="preset in presets" :key="preset.id" :value="preset.id">{{ preset.name }}</option></select></label>
			<StudioTextField v-model="presetName"
				name="presetName"
				:label="t('proofing_gallery', 'Preset name')" />
			<div class="preset-actions">
				<NcButton :disabled="presetSaving || !presetName.trim()" @click="emit('save-preset')">
					{{ t('proofing_gallery', 'Save as new') }}
				</NcButton><NcButton :disabled="presetSaving || selectedPresetId === null" @click="emit('apply-preset')">
					{{ t('proofing_gallery', 'Apply') }}
				</NcButton><NcButton variant="tertiary" :disabled="presetSaving || selectedPresetId === null || !presetName.trim()" @click="emit('update-preset')">
					{{ t('proofing_gallery', 'Update preset') }}
				</NcButton><NcButton class="studio-button--danger"
					variant="tertiary"
					:disabled="presetSaving || selectedPresetId === null"
					@click="emit('remove-preset')">
					{{ t('proofing_gallery', 'Delete preset') }}
				</NcButton>
			</div>
			<p v-if="!presetsLoading && presets.length === 0" class="preset-empty">
				{{ t('proofing_gallery', 'No presets yet. Enter a name to save the current settings.') }}
			</p>
		</details>
	</section>
</template>
