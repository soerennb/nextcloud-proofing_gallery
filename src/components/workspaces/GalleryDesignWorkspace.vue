<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcTextArea from '@nextcloud/vue/components/NcTextArea'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { computed, nextTick, ref, watch } from 'vue'
import EyeOutlineIcon from 'vue-material-design-icons/EyeOutline.vue'
import DesignSection from '../DesignSection.vue'

import type { GallerySettings } from '../../domain/gallerySettings.ts'
import { galleryHeroFileId } from '../../domain/galleryArtwork.ts'
import { publicMetadataOptions } from '../../domain/gallerySettingsOptions.ts'
import { applyGalleryTitleMode, galleryTitleMode } from '../../domain/galleryTitlePresentation.ts'
import type { GalleryTitleMode } from '../../domain/galleryTitlePresentation.ts'
import { ownerPreviewUrl } from '../../services/galleryApi.ts'
import type { DesignAsset } from '../../services/galleryApi.ts'
import type { EventDesignScope } from '../../services/eventApi.ts'
import type { Gallery, MediaItem } from '../../types.ts'
import GalleryArtworkPicker from '../GalleryArtworkPicker.vue'
import GalleryCoverControl from '../GalleryCoverControl.vue'
import GalleryDesignPreview from '../GalleryDesignPreview.vue'
import GalleryMotionControls from '../GalleryMotionControls.vue'
import GallerySortSettings from '../GallerySortSettings.vue'
import GalleryStoryEditor from '../GalleryStoryEditor.vue'

const props = withDefaults(defineProps<{
	gallery: Gallery
	media: MediaItem[]
	previewOpen: boolean
	assetUploading: 'logo' | 'watermark' | null
	assets: DesignAsset[]
	missingStoryMediaIds: number[]
	eventScopes?: EventDesignScope[]
	eventScope?: string
	searchMedia(query: string): Promise<MediaItem[]>
}>(), { eventScopes: () => [], eventScope: 'shared' })
const emit = defineEmits<{
	'upload-asset': [kind: 'logo' | 'watermark', file: File]
	'update:preview-open': [open: boolean]
	'select-event-scope': [scope: string]
}>()
const title = defineModel<string>('title', { required: true })
const settings = defineModel<GallerySettings>('settings', { required: true })
const titleMode = computed<GalleryTitleMode>({
	get: () => galleryTitleMode(settings.value.presentation),
	set: value => applyGalleryTitleMode(settings.value.presentation, value),
})
const previewButton = ref<InstanceType<typeof NcButton> | null>(null)
watch(() => props.previewOpen, async (open, previous) => {
	if (!open && previous && window.innerWidth <= 960) { await nextTick(); previewButton.value?.$el.focus({ preventScroll: true }) }
})
const logoInput = ref<HTMLInputElement | null>(null)
const watermarkInput = ref<HTMLInputElement | null>(null)
const logoAssets = computed(() => props.assets.filter(asset => asset.kind === 'logo'))
const watermarkAssets = computed(() => props.assets.filter(asset => asset.kind === 'watermark'))
const effectiveHeroFileId = computed(() => galleryHeroFileId(settings.value.presentation))
const artworkKind = ref<'coverFileId' | 'heroFileId' | 'logoFileId' | null>(null)
const eventScopeQuery = ref('')
const visibleEventScopes = computed(() => {
	const query = eventScopeQuery.value.trim().toLocaleLowerCase()
	const preferred = props.eventScopes.filter(scope => scope.kind === 'shared' || scope.id === props.eventScope)
	const matches = props.eventScopes.filter(scope => scope.kind === 'recipient' && (!query || scope.label.toLocaleLowerCase().includes(query)))
	return [...new Map([...preferred, ...matches].map(scope => [scope.id, scope])).values()].slice(0, 100)
})

function selectedUpload(kind: 'logo' | 'watermark', event: Event) {
	const input = event.target as HTMLInputElement
	const file = input.files?.[0]
	input.value = ''
	if (file) emit('upload-asset', kind, file)
}

function selectArtwork(fileId: number | null) {
	if (!artworkKind.value || fileId === null) return
	settings.value.presentation[artworkKind.value] = fileId
	if (artworkKind.value === 'logoFileId') settings.value.presentation.logoMode = 'gallery'
	else if (artworkKind.value === 'heroFileId') settings.value.presentation.heroSource = 'custom'
	artworkKind.value = null
}

function previewUrl(fileId: number, width = 560, height = 360): string {
	return ownerPreviewUrl(props.gallery.id, fileId, width, height)
}
</script>

<template>
	<section class="design-layout">
		<div class="mobile-preview-toolbar">
			<NcButton ref="previewButton"
				size="large"
				class="mobile-preview-button"
				@click="emit('update:preview-open', true)">
				<template #icon>
					<EyeOutlineIcon :size="20" />
				</template>
				{{ t('proofing_gallery', 'Preview gallery') }}
			</NcButton>
		</div>
		<div class="settings-section design-fields">
			<div class="section-heading">
				<h2>{{ t('proofing_gallery', 'Appearance') }}</h2>
				<p>{{ t('proofing_gallery', 'Use a compact opening for fast review or a cinematic cover for final delivery.') }}</p>
			</div>
			<label v-if="gallery.deliveryMode === 'event' && eventScopes.length" class="event-preview-scope">
				<span>{{ t('proofing_gallery', 'Preview as') }}</span>
				<input v-if="eventScopes.length > 100"
					v-model="eventScopeQuery"
					type="search"
					:placeholder="t('proofing_gallery', 'Search recipients')">
				<select :value="eventScope" @change="emit('select-event-scope', ($event.target as HTMLSelectElement).value)">
					<option v-for="scope in visibleEventScopes" :key="scope.id" :value="scope.id">
						{{ scope.kind === 'shared' ? t('proofing_gallery', 'Shared content') : scope.label }}
					</option>
				</select>
				<small>{{ t('proofing_gallery', 'This changes only the preview, not client access.') }}</small>
			</label>
			<DesignSection :title="t('proofing_gallery', 'Gallery preview image')" open>
				<p>{{ t('proofing_gallery', 'This image identifies the gallery in the studio overview.') }}</p>
				<GalleryCoverControl v-model="settings.presentation.coverFileId"
					embedded
					:gallery="gallery"
					:hero-source="settings.presentation.heroSource" />
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Public title image and opening')" open>
				<label class="select-field">
					<span>{{ t('proofing_gallery', 'Opening') }}</span>
					<select v-model="settings.presentation.openerStyle" name="openerStyle">
						<option value="minimal">{{ t('proofing_gallery', 'Minimal introduction') }}</option>
						<option value="compact">{{ t('proofing_gallery', 'Compact, media first') }}</option>
						<option value="cinematic">{{ t('proofing_gallery', 'Cinematic cover') }}</option>
					</select>
				</label>
				<p v-if="settings.presentation.openerStyle === 'cinematic' && settings.presentation.heroSource === 'none'" class="field-hint">
					{{ t('proofing_gallery', 'Choose a title image for the cinematic opening. Without one, the gallery opens compactly.') }}
				</p>
				<div class="header-visibility">
					<label class="select-field"><span>{{ t('proofing_gallery', 'Title display') }}</span><select v-model="titleMode" name="titleMode"><option value="large">{{ t('proofing_gallery', 'Large title') }}</option><option value="compact">{{ t('proofing_gallery', 'Compact title') }}</option><option value="hidden">{{ t('proofing_gallery', 'No title') }}</option></select></label>
					<NcCheckboxRadioSwitch v-model="settings.presentation.showMediaCount" type="switch">
						{{ t('proofing_gallery', 'Show photo count in header') }}
					</NcCheckboxRadioSwitch>
				</div>
				<label v-if="titleMode !== 'hidden'" class="select-field"><span>{{ t('proofing_gallery', 'Title alignment') }}</span><select v-model="settings.presentation.titleAlignment" name="titleAlignment"><option value="left">{{ t('proofing_gallery', 'Left') }}</option><option value="center">{{ t('proofing_gallery', 'Centered') }}</option></select></label>
				<NcTextArea v-model="settings.presentation.welcomeMessage" name="welcomeMessage" :label="t('proofing_gallery', 'Welcome message')" />
				<label class="select-field"><span>{{ t('proofing_gallery', 'Public title image') }}</span><select v-model="settings.presentation.heroSource" name="heroSource"><option value="cover">{{ t('proofing_gallery', 'Use preview image') }}</option><option value="custom">{{ t('proofing_gallery', 'Choose a different image') }}</option><option value="none">{{ t('proofing_gallery', 'No title image') }}</option></select></label>
				<p v-if="settings.presentation.heroSource === 'cover'" class="field-hint">
					{{ t('proofing_gallery', 'Follows the gallery preview image above.') }}
				</p>
				<div v-if="settings.presentation.heroSource === 'custom'" class="asset-fields">
					<div>
						<span>{{ t('proofing_gallery', 'Cover image') }}</span><NcButton @click="artworkKind = 'heroFileId'">
							{{ settings.presentation.heroFileId ? t('proofing_gallery', 'Change') : t('proofing_gallery', 'Choose') }}
						</NcButton><NcButton v-if="settings.presentation.heroFileId"
							class="studio-button--danger"
							variant="tertiary"
							@click="settings.presentation.heroFileId = null; settings.presentation.heroSource = 'none'">
							{{ t('proofing_gallery', 'Remove') }}
						</NcButton>
					</div>
				</div>
				<label class="select-field"><span>{{ t('proofing_gallery', 'Title typeface') }}</span><select v-model="settings.presentation.fontPreset" name="fontPreset"><option value="system">{{ t('proofing_gallery', 'System') }}</option><option value="editorial">{{ t('proofing_gallery', 'Editorial serif') }}</option><option value="modern">{{ t('proofing_gallery', 'Studio sans') }}</option></select></label>
				<label v-if="titleMode === 'large'" class="select-field"><span>{{ t('proofing_gallery', 'Large title size') }}</span><select v-model="settings.presentation.titleSize" name="titleSize"><option value="medium">{{ t('proofing_gallery', 'Standard') }}</option><option value="large">{{ t('proofing_gallery', 'Statement') }}</option></select></label>
				<div v-if="settings.presentation.openerStyle !== 'minimal' && effectiveHeroFileId" class="range-fields">
					<label><span>{{ t('proofing_gallery', 'Horizontal cover focus') }}</span><input v-model.number="settings.presentation.heroFocusX"
						name="heroFocusX"
						type="range"
						min="0"
						max="100"><output>{{ settings.presentation.heroFocusX }}%</output></label>
					<label><span>{{ t('proofing_gallery', 'Vertical cover focus') }}</span><input v-model.number="settings.presentation.heroFocusY"
						name="heroFocusY"
						type="range"
						min="0"
						max="100"><output>{{ settings.presentation.heroFocusY }}%</output></label>
				</div>
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Grid and image view')" open>
				<div class="option-grid">
					<label class="select-field"><span>{{ t('proofing_gallery', 'Gallery layout') }}</span><select v-model="settings.presentation.layout" name="layout"><option value="grid">{{ t('proofing_gallery', 'Grid') }}</option><option value="masonry">{{ t('proofing_gallery', 'Masonry') }}</option><option value="list">{{ t('proofing_gallery', 'List') }}</option><option value="story">{{ t('proofing_gallery', 'Story') }}</option></select></label>
					<label class="select-field">
						<span>{{ t('proofing_gallery', 'Gallery browsing') }}</span>
						<select v-model="settings.navigation.browsingMode" name="browsingMode">
							<option value="pages">{{ t('proofing_gallery', 'Pages') }}</option>
							<option value="scroll">{{ t('proofing_gallery', 'Continuous scrolling') }}</option>
						</select>
					</label>
					<label class="select-field"><span>{{ t('proofing_gallery', 'Thumbnail size') }}</span><select v-model="settings.presentation.tileSize" name="tileSize"><option value="small">{{ t('proofing_gallery', 'Small') }}</option><option value="medium">{{ t('proofing_gallery', 'Medium') }}</option><option value="large">{{ t('proofing_gallery', 'Large') }}</option></select></label>
					<label class="select-field"><span>{{ t('proofing_gallery', 'Spacing') }}</span><select v-model="settings.presentation.tileGap" name="tileGap"><option value="tight">{{ t('proofing_gallery', 'Tight') }}</option><option value="normal">{{ t('proofing_gallery', 'Balanced') }}</option><option value="wide">{{ t('proofing_gallery', 'Wide') }}</option></select></label>
					<label class="select-field"><span>{{ t('proofing_gallery', 'Image corners') }}</span><select v-model="settings.presentation.tileRadius" name="tileRadius"><option value="square">{{ t('proofing_gallery', 'Square') }}</option><option value="soft">{{ t('proofing_gallery', 'Soft') }}</option></select></label>
				</div>
				<GallerySortSettings v-model="settings.navigation" :collection="gallery.sourceType === 'collection'" />
				<GalleryStoryEditor v-if="settings.presentation.layout === 'story'"
					v-model="settings.presentation.story"
					:media="media"
					:missing-ids="missingStoryMediaIds"
					:search-media="searchMedia"
					:preview-url="previewUrl" />
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Photos clients see')">
				<NcCheckboxRadioSwitch v-model="settings.security.hideRejectedInPresentation" type="switch">
					{{ t('proofing_gallery', 'Hide photos rejected while culling') }}
				</NcCheckboxRadioSwitch>
				<p class="field-hint">
					{{ t('proofing_gallery', 'Rejected photos stay in your folder but clients cannot open, preview or download them.') }}
				</p>
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Folders and grouping')">
				<div class="option-grid">
					<label class="select-field"><span>{{ t('proofing_gallery', 'Group media') }}</span><select v-model="settings.navigation.groupBy" name="groupBy"><option value="none">{{ t('proofing_gallery', 'No grouping') }}</option><option value="type">{{ t('proofing_gallery', 'By file type') }}</option><option value="folder">{{ t('proofing_gallery', 'By folder') }}</option></select></label>
					<label v-if="gallery.sourceType === 'folder' && settings.navigation.groupBy === 'folder'" class="select-field"><span>{{ t('proofing_gallery', 'Folder grouping depth') }}</span><select v-model.number="settings.navigation.groupDepth" name="groupDepth"><option v-for="depth in 8" :key="depth" :value="depth">{{ depth }}</option></select></label>
				</div>
				<NcCheckboxRadioSwitch v-if="gallery.sourceType === 'folder'" v-model="settings.navigation.folders" type="switch">
					{{ t('proofing_gallery', 'Let clients browse subfolders') }}
				</NcCheckboxRadioSwitch>
				<NcCheckboxRadioSwitch v-if="gallery.sourceType === 'folder'" v-model="settings.navigation.recursive" type="switch">
					{{ t('proofing_gallery', 'Show media from every subfolder in one continuous gallery') }}
				</NcCheckboxRadioSwitch>
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Branding and colors')">
				<label class="select-field"><span>{{ t('proofing_gallery', 'Theme') }}</span><select v-model="settings.presentation.theme" name="theme"><option value="auto">{{ t('proofing_gallery', 'Follow device') }}</option><option value="light">{{ t('proofing_gallery', 'Light') }}</option><option value="dark">{{ t('proofing_gallery', 'Dark') }}</option></select></label>
				<label class="color-field">
					<span>{{ t('proofing_gallery', 'Accent color') }}</span>
					<input v-model="settings.presentation.accentColor" name="accentColor" type="color">
					<code>{{ settings.presentation.accentColor }}</code>
				</label>
				<p class="field-hint">
					{{ t('proofing_gallery', 'Used for actions, active states and focus indicators.') }}
				</p>
				<label class="select-field"><span>{{ t('proofing_gallery', 'Logo') }}</span><select v-model="settings.presentation.logoMode" name="logoMode"><option value="inherit">{{ t('proofing_gallery', 'Use studio logo') }}</option><option value="none">{{ t('proofing_gallery', 'No logo') }}</option><option value="gallery">{{ t('proofing_gallery', 'Choose from gallery') }}</option><option value="upload">{{ t('proofing_gallery', 'Upload for this gallery') }}</option></select></label>
				<label v-if="settings.presentation.logoMode !== 'none'" class="select-field"><span>{{ t('proofing_gallery', 'Logo background') }}</span><select v-model="settings.presentation.logoBackground" name="logoBackground"><option value="transparent">{{ t('proofing_gallery', 'Transparent') }}</option><option value="light">{{ t('proofing_gallery', 'Light') }}</option><option value="dark">{{ t('proofing_gallery', 'Dark') }}</option></select></label>
				<div v-if="settings.presentation.logoMode === 'gallery'" class="asset-fields">
					<div>
						<span>{{ t('proofing_gallery', 'Gallery image') }}</span><NcButton @click="artworkKind = 'logoFileId'">
							{{ settings.presentation.logoFileId ? t('proofing_gallery', 'Change') : t('proofing_gallery', 'Choose') }}
						</NcButton><NcButton v-if="settings.presentation.logoFileId"
							class="studio-button--danger"
							variant="tertiary"
							@click="settings.presentation.logoFileId = null">
							{{ t('proofing_gallery', 'Remove') }}
						</NcButton>
					</div>
				</div>
				<div v-if="settings.presentation.logoMode === 'upload'" class="asset-fields">
					<label v-if="logoAssets.length" class="select-field"><span>{{ t('proofing_gallery', 'Saved logos') }}</span><select v-model="settings.presentation.logoAssetId" name="logoAssetId"><option :value="null">{{ t('proofing_gallery', 'Choose a logo') }}</option><option v-for="asset in logoAssets" :key="asset.id" :value="asset.id">{{ asset.name }}</option></select></label>
					<div>
						<span>{{ settings.presentation.logoAssetId ? t('proofing_gallery', 'Uploaded logo') : t('proofing_gallery', 'No logo uploaded') }}</span>
						<NcButton :disabled="assetUploading !== null" @click="logoInput?.click()">
							{{ settings.presentation.logoAssetId ? t('proofing_gallery', 'Replace') : t('proofing_gallery', 'Upload') }}
						</NcButton>
						<NcButton v-if="settings.presentation.logoAssetId"
							class="studio-button--danger"
							variant="tertiary"
							@click="settings.presentation.logoAssetId = null">
							{{ t('proofing_gallery', 'Remove') }}
						</NcButton>
						<input ref="logoInput"
							class="hidden-file-input"
							type="file"
							accept="image/png,image/jpeg,image/webp,image/svg+xml"
							@change="selectedUpload('logo', $event)">
					</div>
					<p class="field-hint">
						{{ t('proofing_gallery', 'PNG, JPEG, WebP or SVG, up to 5 MiB.') }}
					</p>
				</div>
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Image information')">
				<NcCheckboxRadioSwitch v-model="settings.presentation.showFilenames" type="switch">
					{{ t('proofing_gallery', 'Show filenames') }}
				</NcCheckboxRadioSwitch>
				<fieldset class="metadata-disclosure">
					<legend>{{ t('proofing_gallery', 'Public image information') }}</legend>
					<p>{{ t('proofing_gallery', 'Nothing is shared by default. GPS, keywords, ratings and labels always remain private.') }}</p>
					<p>{{ t('proofing_gallery', 'Selected information appears in the photo viewer. Changing this selection opens that preview scene.') }}</p>
					<div>
						<label v-for="option in publicMetadataOptions" :key="option.value">
							<input v-model="settings.metadata.publicFields" type="checkbox" :value="option.value">
							<span>{{ option.label }}</span>
						</label>
					</div>
				</fieldset>
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Photo viewer')">
				<label class="select-field"><span>{{ t('proofing_gallery', 'Slideshow timing') }}</span><select v-model.number="settings.presentation.slideshowInterval" name="slideshowInterval"><option v-for="seconds in [3, 5, 8, 12, 15]" :key="seconds" :value="seconds">{{ t('proofing_gallery', '{seconds} seconds', { seconds }) }}</option></select></label>
				<GalleryMotionControls v-model="settings.presentation" />
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Preview watermark')">
				<NcTextField v-model="settings.presentation.watermarkText" name="watermarkText" :label="t('proofing_gallery', 'Watermark text')" />
				<div v-if="settings.presentation.watermarkText" class="option-grid">
					<label class="select-field"><span>{{ t('proofing_gallery', 'Text position') }}</span><select v-model="settings.presentation.watermarkTextPosition" name="watermarkTextPosition"><option value="tile">{{ t('proofing_gallery', 'Repeated') }}</option><option value="center">{{ t('proofing_gallery', 'Center') }}</option><option value="top-left">{{ t('proofing_gallery', 'Top left') }}</option><option value="top-right">{{ t('proofing_gallery', 'Top right') }}</option><option value="bottom-left">{{ t('proofing_gallery', 'Bottom left') }}</option><option value="bottom-right">{{ t('proofing_gallery', 'Bottom right') }}</option></select></label>
				</div>
				<div v-if="settings.presentation.watermarkText" class="range-fields">
					<label><span>{{ t('proofing_gallery', 'Text size') }}</span><input v-model.number="settings.presentation.watermarkTextSize"
						name="watermarkTextSize"
						type="range"
						min="8"
						max="72"><output>{{ settings.presentation.watermarkTextSize }} px</output></label>
					<label><span>{{ t('proofing_gallery', 'Text opacity') }}</span><input v-model.number="settings.presentation.watermarkOpacity"
						name="watermarkOpacity"
						type="range"
						min="5"
						max="100"><output>{{ settings.presentation.watermarkOpacity }}%</output></label>
				</div>
				<div class="asset-fields">
					<label v-if="watermarkAssets.length" class="select-field"><span>{{ t('proofing_gallery', 'Saved watermark images') }}</span><select v-model="settings.presentation.watermarkImageAssetId" name="watermarkImageAssetId"><option :value="null">{{ t('proofing_gallery', 'No image watermark') }}</option><option v-for="asset in watermarkAssets" :key="asset.id" :value="asset.id">{{ asset.name }}</option></select></label>
					<div>
						<span>{{ settings.presentation.watermarkImageAssetId ? t('proofing_gallery', 'Watermark image uploaded') : t('proofing_gallery', 'Optional watermark image') }}</span>
						<NcButton :disabled="assetUploading !== null" @click="watermarkInput?.click()">
							{{ settings.presentation.watermarkImageAssetId ? t('proofing_gallery', 'Replace') : t('proofing_gallery', 'Upload') }}
						</NcButton>
						<NcButton v-if="settings.presentation.watermarkImageAssetId"
							class="studio-button--danger"
							variant="tertiary"
							@click="settings.presentation.watermarkImageAssetId = null">
							{{ t('proofing_gallery', 'Remove') }}
						</NcButton>
						<input ref="watermarkInput"
							class="hidden-file-input"
							type="file"
							accept="image/png,image/jpeg,image/webp"
							@change="selectedUpload('watermark', $event)">
					</div>
				</div>
				<div v-if="settings.presentation.watermarkImageAssetId" class="option-grid">
					<label class="select-field"><span>{{ t('proofing_gallery', 'Image position') }}</span><select v-model="settings.presentation.watermarkImagePosition" name="watermarkImagePosition"><option value="center">{{ t('proofing_gallery', 'Center') }}</option><option value="top-left">{{ t('proofing_gallery', 'Top left') }}</option><option value="top-right">{{ t('proofing_gallery', 'Top right') }}</option><option value="bottom-left">{{ t('proofing_gallery', 'Bottom left') }}</option><option value="bottom-right">{{ t('proofing_gallery', 'Bottom right') }}</option></select></label>
				</div>
				<div v-if="settings.presentation.watermarkImageAssetId" class="range-fields">
					<label><span>{{ t('proofing_gallery', 'Image size') }}</span><input v-model.number="settings.presentation.watermarkImageScale"
						name="watermarkImageScale"
						type="range"
						min="5"
						max="50"><output>{{ settings.presentation.watermarkImageScale }}%</output></label>
					<label><span>{{ t('proofing_gallery', 'Image opacity') }}</span><input v-model.number="settings.presentation.watermarkImageOpacity"
						name="watermarkImageOpacity"
						type="range"
						min="5"
						max="100"><output>{{ settings.presentation.watermarkImageOpacity }}%</output></label>
				</div>
			</DesignSection>
		</div>

		<GalleryDesignPreview :gallery="gallery"
			:title="title"
			:settings="settings"
			:media="media"
			:expanded="previewOpen"
			@close="emit('update:preview-open', false)" />
		<GalleryArtworkPicker :open="artworkKind !== null"
			:gallery-id="gallery.id"
			:scope="gallery.deliveryMode === 'event' && artworkKind !== 'coverFileId' ? eventScope : undefined"
			:selected-file-id="artworkKind ? settings.presentation[artworkKind] : null"
			:preview-url="previewUrl"
			@close="artworkKind = null"
			@select="selectArtwork" />
	</section>
</template>
