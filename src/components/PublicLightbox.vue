<script setup lang="ts">
import { readBrowserStorage, safelyStore } from '../domain/publicGalleryPreferences.ts'
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import { IonActionSheet, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonModal, IonTitle, IonToolbar } from '@ionic/vue'
import { t } from '@nextcloud/l10n'
import { chevronBackOutline, chevronForwardOutline, closeOutline, contractOutline, downloadOutline, expandOutline, gridOutline, heart, heartOutline, helpCircleOutline, pauseOutline, playOutline } from 'ionicons/icons'
import { useReducedMotion } from 'motion-v'
import type PhotoSwipe from 'photoswipe'
import type { SlideData } from 'photoswipe'
import 'photoswipe/style.css'
import { usePublicLightboxComments } from '../composables/usePublicLightboxComments.ts'
import { useLightboxFeedbackModal } from '../composables/useLightboxFeedbackModal.ts'
import { publicLightboxSlide } from '../domain/publicLightboxSlide.ts'
import { handlePublicLightboxShortcut } from '../domain/publicLightboxShortcuts.ts'
import { usePublicLightboxChrome } from '../composables/usePublicLightboxChrome.ts'
import { usePublicLightboxLayout } from '../composables/usePublicLightboxLayout.ts'
import { usePublicLightboxPlayback } from '../composables/usePublicLightboxPlayback.ts'
import { usePublicLightboxLiveMedia } from '../composables/usePublicLightboxLiveMedia.ts'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'

import { usePublicLightboxAnnotations } from '../composables/usePublicLightboxAnnotations.ts'
import { usePublicLightboxZoomSurface } from '../composables/usePublicLightboxZoomSurface.ts'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import { annotationNumbersByComment, annotationScreenPoint, annotationThreadPanelLayout, commentsForAnnotationThread, findSelectedAnnotationComment, hasReadyPublicMetadata, resolvedFilmstripPlacement, shouldAutoHideLightboxChrome } from '../domain/lightboxReview.ts'
import type { CollaborationState, MediaItem } from '../publicTypes.ts'
import PublicLightboxAnnotations from './PublicLightboxAnnotations.vue'
import PublicLightboxComments from './PublicLightboxComments.vue'
import PublicLightboxDecisions from './PublicLightboxDecisions.vue'
import PublicLightboxFilmstrip from './PublicLightboxFilmstrip.vue'
import PublicLightboxFeedbackTabs from './PublicLightboxFeedbackTabs.vue'
import PublicLightboxGeneralFeedback from './PublicLightboxGeneralFeedback.vue'
import PublicLightboxHeader from './PublicLightboxHeader.vue'
import PublicLightboxMetadata from './PublicLightboxMetadata.vue'
import { usePublicLightboxNavigation } from '../composables/usePublicLightboxNavigation.ts'
import { usePublicLightboxDecisions } from '../composables/usePublicLightboxDecisions.ts'
import type { PublicLightboxSelection } from '../composables/usePublicLightboxDecisions.ts'
import type { PublicLightboxPaging } from '../composables/usePublicLightboxNavigation.ts'

const props = defineProps<{
	mediaItems: MediaItem[]
	paging?: PublicLightboxPaging
	initialIndex: number
	initialElement?: HTMLElement | null
	settings: GallerySettings
	collaboration: CollaborationState | null
	dimensions: Record<number, { width: number; height: number }>
	mutate(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<boolean>
	previewUrl(item: MediaItem, width?: number, height?: number, mode?: 'cover' | 'fit'): string
	streamUrl(item: MediaItem): string
	downloadUrl(item: MediaItem): string
	previewScene?: 'gallery' | 'photo' | 'slideshow' | 'metadata'
	/** A page-level dialog (the guest identity dialog) is open above the lightbox. */
	pageOverlayOpen?: boolean
	selection?: PublicLightboxSelection
}>()
const emit = defineEmits<{ close: []; 'active-change': [item: MediaItem]; 'toggle-select': [item: MediaItem] }>()

const activeIndex = ref(props.initialIndex)
const activeItem = computed(() => props.mediaItems[activeIndex.value] ?? null)
const activeComments = computed(() => {
	const comments = props.collaboration?.comments.filter(comment => comment.fileId === activeItem.value?.id) ?? []
	const liveThreads = new Set(comments.filter(comment => comment.deletedAt === null).map(comment => comment.threadId ?? comment.id))
	return comments.filter(comment => comment.deletedAt === null || (comment.id === comment.threadId && liveThreads.has(comment.id)))
})
const canDownloadIndividual = computed(() => ['individual', 'all'].includes(props.settings.delivery.downloadScope))
const activeGuestRating = computed(() => props.collaboration?.ratings?.find(value => value.fileId === activeItem.value?.id)
	?? { rating: 0, pick: 'none' as const })

const shell = ref<HTMLElement | null>(null), feedbackOpen = ref(false), metadataOpen = ref(props.previewScene === 'metadata'), shortcutsOpen = ref(false), actionMenuOpen = ref(false)
const touchHint = ref(false)
const overlayOpen = computed(() => actionMenuOpen.value || feedbackOpen.value || metadataOpen.value || shortcutsOpen.value)
const filmstripSessionKey = `proofing-gallery-filmstrip:${window.location.pathname}`
const guestFilmstripHidden = ref(!props.previewScene && readBrowserStorage('session', filmstripSessionKey) === 'hidden')
const { controls, compactLayout, viewportWidth, viewportHeight, viewportTop, viewportBottom, observe, updateCompactPadding, compactPadding, fitImageSlide, trapFocus }
	= usePublicLightboxLayout(shell, () => annotations.updateAnchor(), () => pswp?.updateSize(true))
const feedbackTab = ref<'comments' | 'pins'>('comments')
const reduceMotion = useReducedMotion()
const motionPreset = computed(() => reduceMotion.value ? 'off' : props.settings.presentation?.motionPreset ?? 'expressive')
const configuredFilmstripPlacement = computed(() => resolvedFilmstripPlacement(props.settings.presentation?.lightboxFilmstripPlacement ?? 'auto', viewportWidth.value))
const filmstripAllowed = computed(() => props.mediaItems.length > 1 && configuredFilmstripPlacement.value !== 'hidden')
const filmstripPlacement = computed(() => {
	if (!filmstripAllowed.value || (!compactLayout.value && guestFilmstripHidden.value)) return 'hidden'
	return compactLayout.value ? 'bottom' : configuredFilmstripPlacement.value
})
const autoHideChrome = computed(() => shouldAutoHideLightboxChrome(
	props.settings.mode,
	props.settings.presentation?.lightboxChromeBehavior ?? 'autoHide',
))
const { chromeHidden, wakeChrome, toggleChrome, showChrome, setZoomFocus } = usePublicLightboxChrome({
	autoHide: autoHideChrome, compact: compactLayout,
	delay: computed(() => compactLayout.value ? 4500 : 2200),
	blocked: () => overlayOpen.value
		|| !!shell.value?.querySelector('.lightbox-bar :focus-visible, .lightbox-controls :focus-visible'),
})
const { bindings: decisionBindings, reservedHeight, offered: decisionsOffered, toggleLike, setColor, setGuestRating } = usePublicLightboxDecisions({ settings: () => props.settings, collaboration: () => props.collaboration, selection: () => props.selection, item: activeItem, rating: () => activeGuestRating.value, mutate: props.mutate, compact: compactLayout, hidden: chromeHidden, filmstrip: () => filmstripPlacement.value }), decisions = useTemplateRef<InstanceType<typeof PublicLightboxDecisions>>('decisions')
const hasPublicMetadata = computed(() => hasReadyPublicMetadata(activeItem.value?.metadata))
const navigationButtons = computed(() => [
	{ position: 'previous', text: t('proofing_gallery', 'Previous photo'), icon: chevronBackOutline, disabled: !canStepPrevious.value, handler: () => step(-1) },
	{ position: 'next', text: t('proofing_gallery', 'Next photo'), icon: chevronForwardOutline, disabled: !canStepNext.value, handler: () => step(1) },
])
const actionSheetButtons = computed(() => [
	...(canDownloadIndividual.value
		? [{
				text: t('proofing_gallery', 'Download'),
				icon: downloadOutline,
				handler: downloadActive,
			}]
		: []),
	...(!compactLayout.value && filmstripAllowed.value
		? [{
				text: guestFilmstripHidden.value ? t('proofing_gallery', 'Show thumbnails') : t('proofing_gallery', 'Hide thumbnails'),
				icon: gridOutline,
				handler: toggleFilmstrip,
			}]
		: []),
	{
		text: slideshow.value ? t('proofing_gallery', 'Pause') : t('proofing_gallery', 'Slideshow'),
		icon: slideshow.value ? pauseOutline : playOutline,
		handler: () => setSlideshow(!slideshow.value),
	},
	...(document.fullscreenEnabled
		? [{
				text: fullscreen.value ? t('proofing_gallery', 'Exit full screen') : t('proofing_gallery', 'Full screen'),
				icon: fullscreen.value ? contractOutline : expandOutline,
				handler: toggleFullscreen,
			}]
		: []),
	...(!compactLayout.value
		? [{
				text: t('proofing_gallery', 'Keyboard shortcuts'),
				icon: helpCircleOutline,
				handler: () => { shortcutsOpen.value = true },
			}]
		: []),
	{
		text: t('proofing_gallery', 'Cancel'),
		role: 'cancel',
	},
])

let pswp: PhotoSwipe | null = null
const { loop, canStepPrevious, canStepNext, step, startTouch, endTouch, waitingForPhoto, retryDirection } = usePublicLightboxNavigation({
	items: () => props.mediaItems, paging: () => props.paging, activeIndex, viewer: () => pswp,
	isZoomed: () => (zoomSurface?.markerScale() ?? 1) < 1,
})
const displayPosition = computed(() => activeIndex.value + (props.paging?.offset ?? 0) + 1)
const displayCount = computed(() => props.paging && (props.paging.before || props.paging.after) ? props.paging.total : props.mediaItems.length)
const { slideshow, slideshowSuspended, slideshowCycle, slideshowDuration, fullscreen, scheduleSlideshow, setSlideshow, toggleFullscreen } = usePublicLightboxPlayback({
	shell, preview: () => !!props.previewScene, initialSlideshow: props.previewScene === 'slideshow',
	interval: () => props.settings.presentation.slideshowInterval,
	busy: () => overlayOpen.value,
	canNext: () => canStepNext.value, next: async () => { await step(1); scheduleSlideshow() },
})
const mediaUpdates = usePublicLightboxLiveMedia({
	items: () => props.mediaItems, activeIndex, viewer: () => pswp, toSlide: toSlideData, loop: () => loop.value,
	changed: item => emit('active-change', item), close: () => emit('close'),
})
let unbindZoomSurface: (() => void) | null = null
let zoomSurface: ReturnType<typeof usePublicLightboxZoomSurface> | null = null
let hintTimer: number | undefined
let lastTouchPointerUpAt = 0
let previousBodyOverflow = ''
let previouslyFocused: HTMLElement | null = null
let unmounting = false
const annotations = usePublicLightboxAnnotations({
	activeItem,
	activeComments,
	settings: () => props.settings,
	hasIdentity: () => props.collaboration?.guest !== null,
	mutate: props.mutate,
	photoSwipe: () => pswp,
	zoomSurfaceImage: () => zoomSurface?.activeImage() ?? null,
	markerScale: () => zoomSurface?.markerScale() ?? 1,
	feedbackOpen,
	metadataOpen,
	shell,
})
const feedbackModal = useLightboxFeedbackModal({ open: feedbackOpen, keyboardPositioning: annotations.keyboardPositioning, selectedCommentId: annotations.selectedCommentId, shell })
zoomSurface = usePublicLightboxZoomSurface(() => pswp, () => {
	annotations.syncMarkerScale()
	annotations.scheduleGeometry(false)
}, () => annotations.syncHost(), setZoomFocus)
const {
	host: annotationHost,
	imageBounds: annotationImageBounds,
	draft: annotationDraft,
	anchor: annotationAnchor,
	body: annotationBody,
	error: annotationError,
	composerOpen: annotationComposerOpen,
	keyboardPositioning: annotationKeyboardPositioning,
	submitting: annotationSubmitting,
	selectedCommentId,
	canAnnotate,
} = annotations

const annotationNumbers = computed(() => annotationNumbersByComment(activeComments.value))
const selectedAnnotationComment = computed(() => findSelectedAnnotationComment(activeComments.value, selectedCommentId.value))
const { commentBody, annotationReplyBody, editingCommentId, editingCommentBody, addComment, addAnnotationReply, editComment, saveEditedComment } = usePublicLightboxComments({ item: activeItem, annotation: selectedAnnotationComment, mutate: props.mutate })
const visibleComments = computed(() => commentsForAnnotationThread(activeComments.value, selectedCommentId.value))
const generalComments = computed(() => activeComments.value.filter(comment => comment.annotations.length === 0))
const selectedAnnotationPoint = computed(() => {
	const annotation = selectedAnnotationComment.value?.annotations[0]
	return feedbackOpen.value && annotation && annotationImageBounds.value
		? annotationScreenPoint(annotation, annotationImageBounds.value)
		: null
})
const feedbackPanelLayout = computed(() => annotationThreadPanelLayout({
	viewportWidth: viewportWidth.value,
	viewportHeight: viewportHeight.value,
	annotationPoint: selectedAnnotationPoint.value,
	filmstripSide: filmstripPlacement.value === 'side',
	filmstripBottom: filmstripPlacement.value === 'bottom',
}))
const feedbackPanelClass = computed(() => `proofing-public-overlay lightbox-sheet lightbox-feedback-sheet lightbox-feedback-sheet--${feedbackPanelLayout.value.placement}`)
const feedbackPanelStyle = computed(() => ({
	'--feedback-panel-left': `${feedbackPanelLayout.value.modalLeft}px`,
	'--feedback-panel-top': `${feedbackPanelLayout.value.modalTop + viewportTop.value}px`,
	'--feedback-panel-height': `${feedbackPanelLayout.value.modalHeight}px`,
	'--feedback-panel-bottom': `${viewportBottom.value}px`,
}))

function showAllFeedback() { selectedCommentId.value = null; feedbackTab.value = 'comments' }
function openFeedback() { showAllFeedback(); feedbackOpen.value = true; metadataOpen.value = false }

function bindPhotoSwipeEvents() {
	if (!pswp) return
	pswp.on('beforeResize', updateCompactPadding)
	// The Vue dialog owns Tab focus, including the first Tab after opening.
	pswp.on('keydown', event => { if (event.originalEvent.key === 'Tab') event.preventDefault() })
	pswp.on('change', () => {
		if (!pswp || mediaUpdates.syncing) return
		activeIndex.value = pswp.currIndex
		if (activeItem.value) emit('active-change', activeItem.value)
		feedbackOpen.value = false
		metadataOpen.value = false
		annotations.cancel(false)
		selectedCommentId.value = null
		if (slideshow.value) scheduleSlideshow()
		if (!chromeHidden.value) wakeChrome()
		nextTick(() => { zoomSurface?.mount(); annotations.syncHost() })
	})
	pswp.on('pointerMove', ({ originalEvent }) => {
		if (!chromeHidden.value && (originalEvent.pointerType === 'mouse' || originalEvent.pointerType === 'pen')) wakeChrome()
	})
	pswp.on('pointerDown', ({ originalEvent }) => startTouch(originalEvent))
	pswp.on('pointerUp', ({ originalEvent }) => {
		endTouch(originalEvent)
		if (originalEvent.pointerType === 'touch') lastTouchPointerUpAt = Date.now()
	})
	pswp.on('tapAction', event => {
		if (zoomSurface?.suppressTap()) { event.preventDefault(); return }
		if (!annotations.handleAction(event, true) && props.settings.mode === 'presentation') toggleChrome()
	})
	pswp.on('imageClickAction', event => {
		if (zoomSurface?.suppressTap()) { event.preventDefault(); return }
		if (Date.now() - lastTouchPointerUpAt >= 700
			&& !annotations.handleAction(event, true)
			&& props.settings.mode === 'presentation') toggleChrome()
	})
	pswp.on('bgClickAction', event => {
		if (Date.now() - lastTouchPointerUpAt >= 700) {
			annotations.handleAction(event, false)
			if (props.settings.mode === 'presentation') toggleChrome()
		}
	})
	pswp.on('slideLoad', ({ slide }) => fitImageSlide(slide))
	pswp.on('afterSetContent', ({ slide }) => {
		if (slide === pswp?.currSlide) nextTick(() => { zoomSurface?.mount(); annotations.syncHost() })
	})
	pswp.on('resize', () => { zoomSurface?.refresh(); annotations.scheduleGeometry(true) })
	pswp.on('afterInit', () => {
		pswp?.element?.removeAttribute('role')
		pswp?.element?.removeAttribute('aria-modal')
		pswp?.element?.removeAttribute('aria-label')
		unbindZoomSurface = zoomSurface?.bind() ?? (() => {})
		nextTick(() => { zoomSurface?.mount(); annotations.syncHost() })
		if (!props.previewScene && window.matchMedia('(pointer: coarse)').matches
			&& readBrowserStorage('local', 'proofing-gallery-touch-hint') !== 'seen') {
			touchHint.value = true
			safelyStore(() => localStorage.setItem('proofing-gallery-touch-hint', 'seen'))
			hintTimer = window.setTimeout(() => { touchHint.value = false }, 2600)
		}
	})
	pswp.on('destroy', () => {
		unbindZoomSurface?.()
		unbindZoomSurface = null
		pswp = null
		if (!unmounting) emit('close')
	})
	pswp.on('close', () => {
		if (!unmounting) emit('close')
	})
}

onMounted(async () => {
	previouslyFocused = document.activeElement as HTMLElement | null
	previousBodyOverflow = document.body.style.overflow
	document.body.style.overflow = 'hidden'
	window.addEventListener('keydown', onKeydown, true)

	const { default: PhotoSwipeConstructor } = await import('photoswipe')
	if (unmounting || !shell.value) return
	pswp = new PhotoSwipeConstructor({
		dataSource: props.mediaItems.map(toSlideData),
		index: activeIndex.value,
		appendToEl: shell.value,
		bgOpacity: 1,
		loop: loop.value,
		wheelToZoom: false,
		pinchToClose: false,
		closeOnVerticalDrag: true,
		clickToCloseNonZoomable: false,
		imageClickAction: false,
		bgClickAction: false,
		tapAction: false,
		doubleTapAction: false,
		showHideAnimationType: motionPreset.value === 'off' ? 'none' : 'zoom',
		showAnimationDuration: motionPreset.value === 'off' ? 0 : motionPreset.value === 'subtle' ? 180 : 360,
		hideAnimationDuration: motionPreset.value === 'off' ? 0 : motionPreset.value === 'subtle' ? 150 : 260,
		zoomAnimationDuration: motionPreset.value === 'off' ? 0 : motionPreset.value === 'subtle' ? 180 : 300,
		easing: 'cubic-bezier(.2,.75,.25,1)',
		escKey: false,
		arrowKeys: false,
		trapFocus: false,
		returnFocus: false,
		close: false,
		zoom: false,
		counter: false,
		arrowPrev: false,
		arrowNext: false,
		paddingFn: () => compactLayout.value
			? compactPadding()
			: {
					top: 64,
					bottom: (filmstripPlacement.value === 'bottom' ? 108 : 18) + reservedHeight.value,
					left: window.innerWidth <= 640 ? 8 : 72,
					right: window.innerWidth > 760 && metadataOpen.value
						? 392
						: filmstripPlacement.value === 'side' ? 104 : window.innerWidth <= 640 ? 8 : 72,
				},
	})
	observe()
	bindPhotoSwipeEvents()
	pswp.init()
	wakeChrome()
	nextTick(() => shell.value?.focus())
})

onBeforeUnmount(() => {
	unmounting = true
	window.removeEventListener('keydown', onKeydown, true)
	window.clearTimeout(hintTimer)
	annotations.destroy(); unbindZoomSurface?.(); unbindZoomSurface = null; pswp?.destroy()
	pswp = null
	document.body.style.overflow = previousBodyOverflow
	previouslyFocused?.focus()
})

watch(feedbackOpen, wakeChrome)
watch(metadataOpen, () => { wakeChrome(); nextTick(() => pswp?.updateSize(true)) })
watch(shortcutsOpen, wakeChrome)
watch(actionMenuOpen, wakeChrome)
watch(selectedCommentId, () => { annotationReplyBody.value = '' })
watch([actionMenuOpen, feedbackOpen, metadataOpen, shortcutsOpen], () => {
	if (slideshow.value) scheduleSlideshow()
})
watch([filmstripPlacement, compactLayout], () => pswp?.updateSize(true), { flush: 'post' })
watch(() => props.previewScene, scene => {
	metadataOpen.value = scene === 'metadata'
	setSlideshow(scene === 'slideshow')
})

function toSlideData(item: MediaItem, index: number): SlideData { return publicLightboxSlide(item, index, { dimensions: props.dimensions, initialIndex: props.initialIndex, initialElement: props.initialElement, streamUrl: props.streamUrl, previewUrl: props.previewUrl }) }

function close() { setSlideshow(false); emit('close') }

function downloadActive() { if (activeItem.value) window.location.assign(props.downloadUrl(activeItem.value)) }

function toggleFilmstrip() {
	guestFilmstripHidden.value = !guestFilmstripHidden.value
	if (!props.previewScene) safelyStore(() => sessionStorage.setItem(filmstripSessionKey, guestFilmstripHidden.value ? 'hidden' : 'visible'))
	wakeChrome()
}

function onViewerFocus(event: FocusEvent) {
	if (event.target instanceof HTMLElement && event.target.closest('.lightbox-bar, .lightbox-controls')) wakeChrome()
}

function revealChrome() {
	showChrome()
	nextTick(() => shell.value?.focus())
}

function goTo(index: number) {
	pswp?.goTo(index)
}

function zoom(direction: number) {
	zoomSurface?.zoom(direction)
}

function onKeydown(event: KeyboardEvent) {
	if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return
	if (annotations.handleKeyboard(event)) {
		event.preventDefault()
		return
	}
	if (event.key === 'Escape' && annotationDraft.value) {
		event.preventDefault()
		annotations.cancel()
		return
	}
	// The active Ionic overlay owns its focus and keyboard events, including page-level ones such as the guest dialog.
	if (overlayOpen.value || props.pageOverlayOpen) return
	if (event.key === 'Escape') {
		event.preventDefault()
		if (!event.repeat) close()
		return
	}
	if (event.key === 'Tab') {
		trapFocus(event)
		return
	}
	handlePublicLightboxShortcut(event, {
		step,
		toggleShortcuts: () => { shortcutsOpen.value = !shortcutsOpen.value },
		toggleSlideshow: () => setSlideshow(!slideshow.value),
		decide: kind => decisions.value?.act(kind) ?? false,
	})
}

</script>

<template>
	<div v-if="activeItem"
		ref="shell"
		class="lightbox-shell"
		:class="{ 'lightbox-shell--compact': compactLayout, 'lightbox-shell--motion-off': motionPreset === 'off', 'lightbox-shell--chrome-hidden': chromeHidden, 'lightbox-shell--filmstrip-side': filmstripPlacement === 'side', 'lightbox-shell--annotatable': canAnnotate }"
		role="dialog"
		aria-modal="true"
		:aria-label="activeItem.name"
		tabindex="-1"
		@focusin="onViewerFocus">
		<PublicLightboxHeader
			:compact="compactLayout"
			:inert="chromeHidden"
			:name="settings.presentation.showFilenames ? activeItem.name : ''"
			:position="displayPosition"
			:count="displayCount"
			:is-image="activeItem.mimeType.startsWith('image/')"
			:comment-count="activeComments.length"
			:can-feedback="settings.mode === 'collaboration'"
			:can-download="canDownloadIndividual"
			:has-metadata="hasPublicMetadata"
			:download-url="downloadUrl(activeItem)"
			@close="close"
			@zoom="zoom"
			@feedback="openFeedback"
			@info="metadataOpen = true; feedbackOpen = false"
			@more="actionMenuOpen = true" />
		<div v-if="slideshow && !slideshowSuspended"
			:key="slideshowCycle"
			class="lightbox-slideshow-progress"
			:style="{ '--slideshow-duration': `${slideshowDuration}ms` }"
			aria-hidden="true">
			<i />
		</div>
		<IonActionSheet
			:is-open="actionMenuOpen"
			:css-class="['proofing-public-overlay', 'lightbox-action-sheet']"
			:header="activeItem.name"
			:sub-header="`${displayPosition} / ${displayCount ?? '…'}`"
			:buttons="actionSheetButtons"
			@did-dismiss="actionMenuOpen = false" />
		<button v-if="chromeHidden"
			type="button"
			class="lightbox-chrome-handle"
			@click="revealChrome">
			{{ t('proofing_gallery', 'Show photo controls') }}
		</button>

		<div ref="controls" class="lightbox-controls">
			<IonButton v-for="button in (mediaItems.length > 1 || paging?.before || paging?.after) ? navigationButtons : []"
				:key="button.position"
				class="lightbox-nav"
				:class="`lightbox-nav--${button.position}`"
				fill="solid"
				:disabled="button.disabled"
				:aria-label="button.text"
				@click="button.handler">
				<IonIcon slot="icon-only" :icon="button.icon" aria-hidden="true" />
			</IonButton>
			<PublicLightboxDecisions ref="decisions"
				v-bind="decisionBindings"
				@like="toggleLike"
				@select="emit('toggle-select', activeItem)"
				@decide="pick => setGuestRating(activeGuestRating.rating, pick)" />
			<PublicLightboxFilmstrip
				v-if="filmstripPlacement !== 'hidden'"
				:items="mediaItems"
				:active-index="activeIndex"
				:placement="filmstripPlacement"
				:inert="chromeHidden"
				:preview-url="previewUrl"
				@select="goTo" />
		</div>

		<p v-if="waitingForPhoto" class="lightbox-touch-hint" role="status">
			{{ t('proofing_gallery', 'Loading…') }}
		</p>
		<button v-else-if="retryDirection !== null"
			type="button"
			class="lightbox-touch-hint lightbox-load-retry"
			@click="step(retryDirection)">
			{{ t('proofing_gallery', 'Try again') }}
		</button>
		<Transition v-else name="touch-hint">
			<p v-if="touchHint && !chromeHidden" class="lightbox-touch-hint" role="status">
				{{ t('proofing_gallery', 'Swipe to browse · pinch to zoom · pull down to close') }}
			</p>
		</Transition>

		<PublicLightboxAnnotations
			:host="annotationHost"
			:comments="activeComments"
			:draft="annotationDraft"
			:body="annotationBody"
			:anchor="annotationAnchor"
			:composer-open="annotationComposerOpen"
			:focus-blocked="!feedbackModal.focusReady.value"
			:keyboard-positioning="annotationKeyboardPositioning"
			:submitting="annotationSubmitting"
			:error="annotationError"
			:selected-comment-id="selectedCommentId"
			:viewport-width="viewportWidth"
			:viewport-height="viewportHeight"
			@update:body="annotationBody = $event"
			@submit="annotations.submit"
			@cancel="annotations.cancel"
			@select="annotations.select" />

		<IonModal :is-open="shortcutsOpen"
			:show-backdrop="false"
			css-class="proofing-public-overlay lightbox-dialog lightbox-shortcuts-dialog"
			@did-dismiss="shortcutsOpen = false">
			<IonHeader>
				<IonToolbar>
					<IonTitle>{{ t('proofing_gallery', 'Keyboard shortcuts') }}</IonTitle>
					<IonButtons slot="end">
						<IonButton :aria-label="t('proofing_gallery', 'Close')" @click="shortcutsOpen = false">
							<IonIcon slot="icon-only" :icon="closeOutline" aria-hidden="true" />
						</IonButton>
					</IonButtons>
				</IonToolbar>
			</IonHeader>
			<IonContent class="ion-padding lightbox-shortcuts">
				<dl>
					<div><dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>{{ t('proofing_gallery', 'Previous or next photograph') }}</dd></div>
					<div><dt><kbd>{{ t('proofing_gallery', 'Space') }}</kbd></dt><dd>{{ t('proofing_gallery', 'Start or pause slideshow') }}</dd></div>
					<div><dt><kbd>{{ t('proofing_gallery', 'Esc') }}</kbd></dt><dd>{{ t('proofing_gallery', 'Close panel or lightbox') }}</dd></div>
					<div v-if="decisionsOffered">
						<dt><kbd>L</kbd> <kbd>P</kbd> <kbd>X</kbd></dt><dd>{{ t('proofing_gallery', 'Like, select or keep, set aside') }}</dd>
					</div>
					<div><dt><kbd>?</kbd></dt><dd>{{ t('proofing_gallery', 'Show this help') }}</dd></div>
				</dl>
				<small>{{ t('proofing_gallery', 'Slideshow interval: {seconds} seconds', { seconds: settings.presentation?.slideshowInterval ?? 5 }) }}</small>
			</IonContent>
		</IonModal>
		<PublicLightboxMetadata :open="metadataOpen" :item="activeItem" @close="metadataOpen = false" />
		<IonModal :is-open="settings.mode === 'collaboration' && feedbackOpen"
			:data-presented="feedbackModal.presented.value"
			:animated="false"
			:show-backdrop="false"
			:css-class="feedbackPanelClass"
			:style="feedbackPanelStyle"
			@will-present="feedbackModal.willPresent"
			@did-present="feedbackModal.didPresent"
			@will-dismiss="feedbackModal.willDismiss"
			@did-dismiss="feedbackModal.didDismiss">
			<IonHeader>
				<IonToolbar>
					<IonTitle>
						{{ selectedAnnotationComment
							? t('proofing_gallery', 'Point comment {number}', { number: annotationNumbers.get(selectedAnnotationComment.id)?.[0] ?? 0 })
							: t('proofing_gallery', 'Feedback') }}
					</IonTitle>
					<IonButtons slot="end">
						<IonButton v-if="!selectedAnnotationComment && settings.review.likes"
							:aria-label="t('proofing_gallery', 'Like')"
							:aria-pressed="collaboration?.likes[activeItem.id]?.mine ?? false"
							@click="toggleLike">
							<IonIcon slot="icon-only"
								:icon="collaboration?.likes[activeItem.id]?.mine ? heart : heartOutline"
								aria-hidden="true" />
						</IonButton>
						<IonButton :aria-label="t('proofing_gallery', 'Close feedback')" @click="feedbackOpen = false">
							<IonIcon slot="icon-only" :icon="closeOutline" aria-hidden="true" />
						</IonButton>
					</IonButtons>
				</IonToolbar>
			</IonHeader>
			<IonContent class="lightbox-feedback">
				<div class="lightbox-feedback__body ion-padding">
					<p v-if="!selectedAnnotationComment" class="lightbox-sheet__filename lightbox-sheet__filename--feedback">
						{{ activeItem.name }}
					</p>
					<PublicLightboxFeedbackTabs v-if="!selectedAnnotationComment"
						v-model="feedbackTab"
						:can-annotate="canAnnotate"
						:comments="activeComments"
						:annotation-numbers="annotationNumbers"
						:editing-comment-id="editingCommentId"
						:editing-comment-body="editingCommentBody"
						@start-annotation="annotations.startKeyboard"
						@open-thread="annotations.select"
						@edit="editComment"
						@save="saveEditedComment"
						@update:editing-comment-body="editingCommentBody = $event"
						@cancel-edit="editingCommentId = null"
						@delete="mutate(`comments/${$event}`, 'DELETE')">
						<template #comments>
							<PublicLightboxGeneralFeedback
								v-model:comment-body="commentBody"
								:item="activeItem"
								:settings="settings"
								:collaboration="collaboration"
								:active-guest-rating="activeGuestRating"
								:comments="generalComments"
								:annotation-numbers="annotationNumbers"
								:editing-comment-id="editingCommentId"
								:editing-comment-body="editingCommentBody"
								@set-color="setColor"
								@set-rating="setGuestRating"
								@submit-comment="addComment"
								@edit="editComment"
								@save="saveEditedComment"
								@update:editing-comment-body="editingCommentBody = $event"
								@cancel-edit="editingCommentId = null"
								@delete="mutate(`comments/${$event}`, 'DELETE')" />
						</template>
					</PublicLightboxFeedbackTabs>
					<PublicLightboxComments v-else-if="settings.review?.comments !== false"
						:editing-comment-body="editingCommentBody"
						:comments="visibleComments"
						:annotation-numbers="annotationNumbers"
						:selected-comment-id="selectedCommentId"
						:editing-comment-id="editingCommentId"
						@edit="editComment"
						@save="saveEditedComment"
						@update:editing-comment-body="editingCommentBody = $event"
						@cancel-edit="editingCommentId = null"
						@delete="mutate(`comments/${$event}`, 'DELETE')" />
				</div>
			</IonContent>
			<form v-if="selectedAnnotationComment && settings.review?.comments !== false" class="annotation-reply-form" @submit.prevent="addAnnotationReply">
				<textarea v-model="annotationReplyBody"
					name="annotationReply"
					required
					maxlength="5000"
					:placeholder="t('proofing_gallery', 'Write a comment…')"
					:aria-label="t('proofing_gallery', 'Comment')" />
				<button type="submit" :disabled="!annotationReplyBody.trim()">
					{{ t('proofing_gallery', 'Comment') }}
				</button>
			</form>
		</IonModal>
	</div>
</template>

<style scoped src="./styles/PublicLightbox.css"></style>
