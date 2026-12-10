<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CellphoneIcon from 'vue-material-design-icons/Cellphone.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import MonitorIcon from 'vue-material-design-icons/Monitor.vue'
import OpenInNewIcon from 'vue-material-design-icons/OpenInNew.vue'
import StudioSegmented from './StudioSegmented.vue'

import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { Gallery, MediaItem } from '../types.ts'

const props = defineProps<{ gallery: Gallery; title: string; settings: GallerySettings; media: MediaItem[]; expanded: boolean }>()
const emit = defineEmits<{ close: [] }>()

const PREVIEW_UPDATE_MESSAGE = 'proofing-gallery:preview'
const PREVIEW_READY_MESSAGE = 'proofing-gallery:preview-ready'
const PREVIEW_FRAME_URL = generateUrl('/apps/proofing_gallery/preview-frame')

const exactUrl = computed(() => props.gallery.shareToken ? generateUrl('/s/{token}', { token: props.gallery.shareToken }) : null)
const viewport = ref<'desktop' | 'phone'>('desktop')
const scene = ref<'gallery' | 'photo' | 'slideshow' | 'metadata'>('gallery')
const preview = ref<HTMLElement | null>(null)
const closeButton = ref<HTMLButtonElement | null>(null)
const frame = ref<HTMLIFrameElement | null>(null)
const stage = ref<HTMLElement | null>(null)
// The phone frame renders the gallery at a real 390 x 844 CSS viewport and scales the whole device to fit.
const PHONE = { width: 390, height: 844, bezel: 12, top: 34 }
const phoneScale = ref(1)
const deviceOptions = computed(() => [
	{ value: 'desktop' as const, label: t('proofing_gallery', 'Desktop'), icon: MonitorIcon },
	{ value: 'phone' as const, label: t('proofing_gallery', 'Phone'), icon: CellphoneIcon },
])
const sceneOptions = computed(() => [
	{ value: 'gallery' as const, label: t('proofing_gallery', 'Gallery') },
	{ value: 'photo' as const, label: t('proofing_gallery', 'Photo viewer') },
	{ value: 'slideshow' as const, label: t('proofing_gallery', 'Slideshow') },
	{ value: 'metadata' as const, label: t('proofing_gallery', 'Image information') },
])
const address = computed(() => `${window.location.host}${exactUrl.value ?? generateUrl('/s/…')}`)
function measureStage() {
	const box = stage.value?.getBoundingClientRect()
	if (!box?.width) return
	const width = PHONE.width + PHONE.bezel * 2, height = PHONE.height + PHONE.top + PHONE.bezel
	phoneScale.value = Math.min(1, (box.width - 32) / width, (box.height - 32) / height)
}
let stageObserver: ResizeObserver | null = null
const sceneHint = computed(() => ({
	gallery: t('proofing_gallery', 'Shows the opening, header, layout and gallery tiles.'),
	photo: t('proofing_gallery', 'Shows the photo viewer, controls and filmstrip.'),
	slideshow: t('proofing_gallery', 'Shows slideshow chrome and timing without advancing the photo.'),
	metadata: props.settings.metadata.publicFields.length
		? t('proofing_gallery', 'Shows only image information selected for public sharing.')
		: t('proofing_gallery', 'Select public image information to make this panel available to guests.'),
})[scene.value])

// Like the public gallery, "use preview image" falls back to the automatically chosen preview image.
function withAutomaticCover(settings: GallerySettings): GallerySettings {
	const summary = props.gallery.mediaSummary
	if (settings.presentation.coverFileId !== null || !summary.coverFileId || !summary.coverMimeType?.startsWith('image/')) return settings
	return { ...settings, presentation: { ...settings.presentation, coverFileId: summary.coverFileId } }
}

function previewState() {
	return {
		galleryId: props.gallery.id,
		title: props.title,
		settings: withAutomaticCover(props.settings),
		items: props.media,
		scene: scene.value,
	}
}

// Reactive Vue objects cannot cross structured clone, so the message payload
// is reduced to plain JSON first.
function plainPreviewState() {
	return JSON.parse(JSON.stringify(previewState())) as { galleryId: number; title: string; settings: GallerySettings; items: MediaItem[] }
}

function postState() {
	frame.value?.contentWindow?.postMessage({ type: PREVIEW_UPDATE_MESSAGE, ...plainPreviewState() }, window.location.origin)
}

function onMessage(event: MessageEvent) {
	if (event.source !== frame.value?.contentWindow) return
	if (event.data?.type === PREVIEW_READY_MESSAGE) postState()
}

function onPreviewKey(event: KeyboardEvent) {
	if (!props.expanded) return
	if (event.key === 'Escape') { event.preventDefault(); emit('close'); return }
	if (event.key !== 'Tab') return
	const controls = [...(preview.value?.querySelectorAll<HTMLElement>('button, select, a[href]') ?? [])].filter(el => el.getClientRects().length)
	const first = controls[0], last = controls.at(-1)
	if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === frame.value)) { event.preventDefault(); first?.focus() }
}
function frameLoaded() {
	frame.value?.contentDocument?.addEventListener('keydown', onPreviewKey)
}
watch(() => props.expanded, async expanded => { if (expanded) { await nextTick(); closeButton.value?.focus() } })
function onResize() { if (props.expanded && window.innerWidth > 960) emit('close') }
onMounted(() => {
	window.addEventListener('message', onMessage); window.addEventListener('keydown', onPreviewKey); window.addEventListener('resize', onResize)
	if (typeof ResizeObserver === 'function' && stage.value) { stageObserver = new ResizeObserver(measureStage); stageObserver.observe(stage.value) }
	measureStage()
})
onBeforeUnmount(() => {
	window.removeEventListener('message', onMessage)
	window.removeEventListener('keydown', onPreviewKey)
	window.removeEventListener('resize', onResize)
	stageObserver?.disconnect()
	frame.value?.contentDocument?.removeEventListener('keydown', onPreviewKey)
})
watch(() => [props.title, props.settings, props.media, scene.value], postState, { deep: true })
watch(() => props.settings.metadata.publicFields.join('|'), (fields, previousFields) => {
	if (fields !== previousFields) scene.value = 'metadata'
})
</script>

<template>
	<Teleport to="#proofing_gallery" :disabled="!expanded">
		<aside ref="preview"
			class="gallery-preview"
			:role="expanded ? 'dialog' : undefined"
			:aria-modal="expanded ? true : undefined"
			:aria-label="t('proofing_gallery', 'Live preview')"
			:class="{ 'gallery-preview--expanded': expanded }">
			<div class="gallery-preview__bar">
				<strong>{{ t('proofing_gallery', 'Live preview') }}</strong>
				<StudioSegmented v-model="viewport"
					class="gallery-preview__devices"
					name="previewViewport"
					hide-label
					:label="t('proofing_gallery', 'Preview size')"
					:options="deviceOptions" />
				<a v-if="exactUrl"
					:href="exactUrl"
					target="_blank"
					rel="noopener"><OpenInNewIcon :size="16" aria-hidden="true" />{{ t('proofing_gallery', 'Open published gallery') }}</a>
				<button ref="closeButton"
					class="gallery-preview__close"
					type="button"
					:aria-label="t('proofing_gallery', 'Close preview')"
					@click="emit('close')">
					<CloseIcon :size="20" />
				</button>
			</div>
			<div class="gallery-preview__controls">
				<StudioSegmented v-model="scene"
					class="gallery-preview__scenes"
					name="previewScene"
					hide-label
					:label="t('proofing_gallery', 'Scene')"
					:options="sceneOptions" />
			</div>
			<p class="gallery-preview__hint">
				{{ sceneHint }} {{ t('proofing_gallery', 'Preview interactions are disabled.') }}
			</p>
			<div ref="stage" class="gallery-preview__viewport" :class="{ 'gallery-preview__viewport--phone': viewport === 'phone' }">
				<div v-if="viewport === 'phone'" class="preview-phone-slot" :style="{ width: `${(PHONE.width + PHONE.bezel * 2) * phoneScale}px`, height: `${(PHONE.height + PHONE.top + PHONE.bezel) * phoneScale}px` }">
					<div class="preview-device preview-device--phone" :style="{ transform: `scale(${phoneScale})` }">
						<span class="preview-device__island" aria-hidden="true" />
						<iframe ref="frame"
							class="gallery-preview__frame"
							:title="t('proofing_gallery', 'Live preview')"
							:src="PREVIEW_FRAME_URL"
							@load="frameLoaded" />
					</div>
				</div>
				<div v-else class="preview-device preview-device--desktop">
					<div class="preview-device__browser" aria-hidden="true">
						<span class="preview-device__dots"><i /><i /><i /></span>
						<span class="preview-device__address">{{ address }}</span>
					</div>
					<iframe ref="frame"
						class="gallery-preview__frame"
						:title="t('proofing_gallery', 'Live preview')"
						:src="PREVIEW_FRAME_URL"
						@load="frameLoaded" />
				</div>
			</div>
		</aside>
	</Teleport>
</template>

<style scoped src="./styles/GalleryDesignPreview.css"></style>
