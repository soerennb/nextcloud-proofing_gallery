<script setup lang="ts">
import { t } from '../../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import { computed, nextTick, ref, watch } from 'vue'
import BookOpenPageVariantOutlineIcon from 'vue-material-design-icons/BookOpenPageVariantOutline.vue'
import EyeOutlineIcon from 'vue-material-design-icons/EyeOutline.vue'
import FormatAlignCenterIcon from 'vue-material-design-icons/FormatAlignCenter.vue'
import FormatAlignLeftIcon from 'vue-material-design-icons/FormatAlignLeft.vue'
import ThemeLightDarkIcon from 'vue-material-design-icons/ThemeLightDark.vue'
import ViewAgendaOutlineIcon from 'vue-material-design-icons/ViewAgendaOutline.vue'
import ViewDashboardOutlineIcon from 'vue-material-design-icons/ViewDashboardOutline.vue'
import ViewGridOutlineIcon from 'vue-material-design-icons/ViewGridOutline.vue'
import WeatherNightIcon from 'vue-material-design-icons/WeatherNight.vue'
import WeatherSunnyIcon from 'vue-material-design-icons/WeatherSunny.vue'
import '@fontsource-variable/geist/wght.css'
import DesignSection from '../DesignSection.vue'
import StudioSegmented from '../StudioSegmented.vue'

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
const logoAssets = computed(() => props.assets.filter(asset => asset.kind === 'logo'))
const effectiveHeroFileId = computed(() => galleryHeroFileId(settings.value.presentation))
const heroMissing = computed(() => settings.value.presentation.heroSource === 'none' || (settings.value.presentation.heroSource === 'custom' && !settings.value.presentation.heroFileId))
const artworkKind = ref<'coverFileId' | 'heroFileId' | 'logoFileId' | null>(null)
// Cinematic needs a picture; choosing it without one goes straight to the image picker instead of silently opening compactly.
watch(() => settings.value.presentation.openerStyle, (style, previous) => {
	if (style !== 'cinematic' || previous === undefined || !heroMissing.value) return
	settings.value.presentation.heroSource = 'custom'
	artworkKind.value = 'heroFileId'
})
const eventScopeQuery = ref('')
const visibleEventScopes = computed(() => {
	const query = eventScopeQuery.value.trim().toLocaleLowerCase()
	const preferred = props.eventScopes.filter(scope => scope.kind === 'shared' || scope.id === props.eventScope)
	const matches = props.eventScopes.filter(scope => scope.kind === 'recipient' && (!query || scope.label.toLocaleLowerCase().includes(query)))
	return [...new Map([...preferred, ...matches].map(scope => [scope.id, scope])).values()].slice(0, 100)
})

const choices = computed(() => ({
	opening: [
		{ value: 'minimal' as const, label: t('proofing_gallery', 'Minimal') },
		{ value: 'compact' as const, label: t('proofing_gallery', 'Compact') },
		{ value: 'cinematic' as const, label: t('proofing_gallery', 'Cinematic') },
	],
	title: [
		{ value: 'large' as const, label: t('proofing_gallery', 'Large') },
		{ value: 'compact' as const, label: t('proofing_gallery', 'Compact') },
		{ value: 'hidden' as const, label: t('proofing_gallery', 'No title') },
	],
	alignment: [
		{ value: 'left' as const, label: t('proofing_gallery', 'Left'), icon: FormatAlignLeftIcon },
		{ value: 'center' as const, label: t('proofing_gallery', 'Centered'), icon: FormatAlignCenterIcon },
	],
	typeface: [
		{ value: 'editorial' as const, label: t('proofing_gallery', 'Editorial'), fontFamily: '"Newsreader Variable", Georgia, serif' },
		{ value: 'modern' as const, label: t('proofing_gallery', 'Modern'), fontFamily: '"Geist Variable", sans-serif' },
		{ value: 'system' as const, label: t('proofing_gallery', 'System'), fontFamily: 'system-ui, sans-serif' },
	],
	titleSize: [
		{ value: 'medium' as const, label: t('proofing_gallery', 'Standard') },
		{ value: 'large' as const, label: t('proofing_gallery', 'Statement') },
	],
	layout: [
		{ value: 'grid' as const, label: t('proofing_gallery', 'Grid'), icon: ViewGridOutlineIcon },
		{ value: 'masonry' as const, label: t('proofing_gallery', 'Masonry'), icon: ViewDashboardOutlineIcon },
		{ value: 'list' as const, label: t('proofing_gallery', 'List'), icon: ViewAgendaOutlineIcon },
		{ value: 'story' as const, label: t('proofing_gallery', 'Story'), icon: BookOpenPageVariantOutlineIcon },
	],
	browsing: [
		{ value: 'pages' as const, label: t('proofing_gallery', 'Pages') },
		{ value: 'scroll' as const, label: t('proofing_gallery', 'Continuous scrolling') },
	],
	tileSize: [
		{ value: 'small' as const, label: t('proofing_gallery', 'Small') },
		{ value: 'medium' as const, label: t('proofing_gallery', 'Medium') },
		{ value: 'large' as const, label: t('proofing_gallery', 'Large') },
	],
	spacing: [
		{ value: 'tight' as const, label: t('proofing_gallery', 'Tight') },
		{ value: 'normal' as const, label: t('proofing_gallery', 'Balanced') },
		{ value: 'wide' as const, label: t('proofing_gallery', 'Wide') },
	],
	corners: [
		{ value: 'square' as const, label: t('proofing_gallery', 'Square') },
		{ value: 'soft' as const, label: t('proofing_gallery', 'Soft') },
	],
	theme: [
		{ value: 'auto' as const, label: t('proofing_gallery', 'Follow device'), icon: ThemeLightDarkIcon },
		{ value: 'light' as const, label: t('proofing_gallery', 'Light'), icon: WeatherSunnyIcon },
		{ value: 'dark' as const, label: t('proofing_gallery', 'Dark'), icon: WeatherNightIcon },
	],
}))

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
		<div class="settings-section design-fields design-inspector">
			<div class="section-heading">
				<h2>{{ t('proofing_gallery', 'Appearance') }}</h2>
				<p>{{ t('proofing_gallery', 'Every change shows in the preview at once.') }}</p>
			</div>
			<label v-if="gallery.deliveryMode === 'event' && eventScopes.length" class="studio-field event-preview-scope">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Preview as') }}</span>
				<input v-if="eventScopes.length > 100"
					v-model="eventScopeQuery"
					type="search"
					:placeholder="t('proofing_gallery', 'Search recipients')">
				<select :value="eventScope" @change="emit('select-event-scope', ($event.target as HTMLSelectElement).value)">
					<option v-for="scope in visibleEventScopes" :key="scope.id" :value="scope.id">
						{{ scope.kind === 'shared' ? t('proofing_gallery', 'Shared content') : scope.label }}
					</option>
				</select>
				<small class="studio-field__help">{{ t('proofing_gallery', 'This changes only the preview, not client access.') }}</small>
			</label>
			<DesignSection :title="t('proofing_gallery', 'Opening')" open>
				<StudioSegmented v-model="settings.presentation.openerStyle"
					name="openerStyle"
					:label="t('proofing_gallery', 'Opening style')"
					:options="choices.opening" />
				<label class="studio-field">
					<span class="studio-field__label">{{ t('proofing_gallery', 'Public title image') }}</span>
					<select v-model="settings.presentation.heroSource" name="heroSource"><option value="cover">{{ t('proofing_gallery', 'Use preview image') }}</option><option value="custom">{{ t('proofing_gallery', 'Choose a different image') }}</option><option value="none">{{ t('proofing_gallery', 'No title image') }}</option></select>
					<small v-if="settings.presentation.openerStyle === 'cinematic' && heroMissing" class="studio-field__help">{{ t('proofing_gallery', 'Choose a title image for the cinematic opening. Without one, the gallery opens compactly.') }}</small>
					<small v-else-if="settings.presentation.heroSource === 'cover'" class="studio-field__help">{{ t('proofing_gallery', 'Follows the gallery preview image below.') }}</small>
				</label>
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
					<p class="studio-field__help">
						{{ t('proofing_gallery', 'Check faces in the preview. A portrait photo is shown from its upper part until you move the focus.') }}
					</p>
				</div>
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Title and welcome')" open>
				<StudioSegmented v-model="titleMode"
					name="titleMode"
					:label="t('proofing_gallery', 'Title display')"
					:options="choices.title" />
				<template v-if="titleMode !== 'hidden'">
					<StudioSegmented v-model="settings.presentation.fontPreset"
						name="fontPreset"
						:label="t('proofing_gallery', 'Title typeface')"
						:options="choices.typeface" />
					<div class="design-inspector__pair">
						<StudioSegmented v-model="settings.presentation.titleAlignment"
							name="titleAlignment"
							:label="t('proofing_gallery', 'Title alignment')"
							:options="choices.alignment" />
						<StudioSegmented v-if="titleMode === 'large'"
							v-model="settings.presentation.titleSize"
							name="titleSize"
							:label="t('proofing_gallery', 'Large title size')"
							:options="choices.titleSize" />
					</div>
				</template>
				<label class="studio-field">
					<span class="studio-field__label">{{ t('proofing_gallery', 'Welcome message') }}</span>
					<textarea v-model="settings.presentation.welcomeMessage" name="welcomeMessage" rows="3" />
				</label>
				<NcCheckboxRadioSwitch v-model="settings.presentation.showMediaCount" type="switch">
					{{ t('proofing_gallery', 'Show photo count in header') }}
				</NcCheckboxRadioSwitch>
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Layout')" open>
				<StudioSegmented v-model="settings.presentation.layout"
					name="layout"
					:label="t('proofing_gallery', 'Gallery layout')"
					:options="choices.layout" />
				<StudioSegmented v-model="settings.presentation.tileSize"
					name="tileSize"
					:label="t('proofing_gallery', 'Thumbnail size')"
					:options="choices.tileSize" />
				<div class="design-inspector__pair">
					<StudioSegmented v-model="settings.presentation.tileGap"
						name="tileGap"
						:label="t('proofing_gallery', 'Spacing')"
						:options="choices.spacing" />
					<StudioSegmented v-model="settings.presentation.tileRadius"
						name="tileRadius"
						:label="t('proofing_gallery', 'Image corners')"
						:options="choices.corners" />
				</div>
				<StudioSegmented v-model="settings.navigation.browsingMode"
					name="browsingMode"
					:label="t('proofing_gallery', 'Gallery browsing')"
					:options="choices.browsing" />
				<GalleryStoryEditor v-if="settings.presentation.layout === 'story'"
					v-model="settings.presentation.story"
					:media="media"
					:missing-ids="missingStoryMediaIds"
					:search-media="searchMedia"
					:preview-url="previewUrl" />
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Colors and branding')" open>
				<StudioSegmented v-model="settings.presentation.theme"
					name="theme"
					:label="t('proofing_gallery', 'Theme')"
					:options="choices.theme" />
				<label class="studio-field color-field">
					<span class="studio-field__label">{{ t('proofing_gallery', 'Accent color') }}</span>
					<span class="color-field__control"><input v-model="settings.presentation.accentColor" name="accentColor" type="color"><code>{{ settings.presentation.accentColor }}</code></span>
					<small class="studio-field__help">{{ t('proofing_gallery', 'Used for actions, active states and focus indicators.') }}</small>
				</label>
				<div class="design-inspector__pair">
					<label class="studio-field"><span class="studio-field__label">{{ t('proofing_gallery', 'Logo') }}</span><select v-model="settings.presentation.logoMode" name="logoMode"><option value="inherit">{{ t('proofing_gallery', 'Use studio logo') }}</option><option value="none">{{ t('proofing_gallery', 'No logo') }}</option><option value="gallery">{{ t('proofing_gallery', 'Choose from gallery') }}</option><option value="upload">{{ t('proofing_gallery', 'Upload for this gallery') }}</option></select></label>
					<label v-if="settings.presentation.logoMode !== 'none'" class="studio-field"><span class="studio-field__label">{{ t('proofing_gallery', 'Logo background') }}</span><select v-model="settings.presentation.logoBackground" name="logoBackground"><option value="transparent">{{ t('proofing_gallery', 'Transparent') }}</option><option value="light">{{ t('proofing_gallery', 'Light') }}</option><option value="dark">{{ t('proofing_gallery', 'Dark') }}</option></select></label>
				</div>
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
					<label v-if="logoAssets.length" class="studio-field"><span class="studio-field__label">{{ t('proofing_gallery', 'Saved logos') }}</span><select v-model="settings.presentation.logoAssetId" name="logoAssetId"><option :value="null">{{ t('proofing_gallery', 'Choose a logo') }}</option><option v-for="asset in logoAssets" :key="asset.id" :value="asset.id">{{ asset.name }}</option></select></label>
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
					<p class="studio-field__help">
						{{ t('proofing_gallery', 'PNG, JPEG, WebP or SVG, up to 5 MiB.') }}
					</p>
				</div>
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Photo viewer')">
				<label class="studio-field"><span class="studio-field__label">{{ t('proofing_gallery', 'Slideshow timing') }}</span><select v-model.number="settings.presentation.slideshowInterval" name="slideshowInterval"><option v-for="seconds in [3, 5, 8, 12, 15]" :key="seconds" :value="seconds">{{ t('proofing_gallery', '{seconds} seconds', { seconds }) }}</option></select></label>
				<GalleryMotionControls v-model="settings.presentation" />
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Image information')">
				<NcCheckboxRadioSwitch v-model="settings.presentation.showFilenames" type="switch">
					{{ t('proofing_gallery', 'Show filenames') }}
				</NcCheckboxRadioSwitch>
				<fieldset class="metadata-disclosure">
					<legend>{{ t('proofing_gallery', 'Public image information') }}</legend>
					<p>{{ t('proofing_gallery', 'Nothing is shared by default. GPS, keywords, ratings and labels always remain private.') }}</p>
					<div>
						<label v-for="option in publicMetadataOptions" :key="option.value">
							<input v-model="settings.metadata.publicFields" type="checkbox" :value="option.value">
							<span>{{ option.label }}</span>
						</label>
					</div>
				</fieldset>
			</DesignSection>
			<DesignSection :title="t('proofing_gallery', 'Gallery preview image')">
				<p class="studio-field__help">
					{{ t('proofing_gallery', 'This image identifies the gallery in the studio overview.') }}
				</p>
				<GalleryCoverControl v-model="settings.presentation.coverFileId"
					embedded
					:gallery="gallery"
					:hero-source="settings.presentation.heroSource" />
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

<style src="../styles/GalleryDesignInspector.css"></style>
