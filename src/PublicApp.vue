<script setup lang="ts">
import BadgeRetry from './components/BadgeRetry.vue'
import { matchesInitialGalleryPage } from './composables/usePublicGallerySort.ts'
import { n, t } from './l10n.ts'
import { generateUrl } from '@nextcloud/router'
import { IonAlert, IonApp, IonLoading, IonPage, IonToast } from '@ionic/vue'
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue'

import { groupLabel } from './domain/publicGalleryMedia.ts'
import { usePublicGridGeometry } from './composables/usePublicGridGeometry.ts'
import { publicGalleryThemeStyle } from './domain/publicGalleryThemeStyle.ts'
import { PUBLIC_GALLERY_PAGE_SIZE } from './domain/publicGalleryNavigation.ts'
import { galleryHasLogo, galleryTitleMode } from './domain/galleryTitlePresentation.ts'
import type { MediaItem, PublicGallery, PublicGalleryPage } from './publicTypes.ts'
import { publicGalleryPageQuery } from './services/publicGalleryApi.ts'
import { publicPreviewPath } from './domain/mediaPreviewUrl.ts'
import { usePublicPageSwipe } from './composables/usePublicPageSwipe.ts'
import { usePublicSelection } from './composables/usePublicSelection.ts'
import { usePublicSelectionSending } from './composables/usePublicSelectionSending.ts'
import { usePublicBottomBars } from './composables/usePublicBottomBars.ts'
import { publicMediaCountLabel } from './domain/publicMediaCount.ts'
import { publicEmptyState } from './domain/publicEmptyState.ts'
import { publicGalleryStatus } from './domain/publicGalleryStatus.ts'
import { usePublicHero } from './composables/usePublicHero.ts'
import { focusRegion, usePublicFocusReturn } from './composables/usePublicFocusReturn.ts'
import { usePublicGalleryControls } from './composables/usePublicGalleryControls.ts'
import { usePublicGalleryNavigation } from './composables/usePublicGalleryNavigation.ts'
import { usePublicGalleryPage } from './composables/usePublicGalleryPage.ts'
import { usePublicGalleryScroll } from './composables/usePublicGalleryScroll.ts'
import { usePublicCollaboration } from './composables/usePublicCollaboration.ts'
import { usePublicLiveUpdates } from './composables/usePublicLiveUpdates.ts'
import PublicEmptyMessage from './components/PublicEmptyMessage.vue'
import PublicKioskPhotoNotice from './components/PublicKioskPhotoNotice.vue'
import { usePublicAppearance } from './composables/usePublicAppearance.ts'
import { usePublicDownloads } from './composables/usePublicDownloads.ts'
import { usePublicMediaDimensions } from './composables/usePublicMediaDimensions.ts'
import { usePublicReviewRound } from './composables/usePublicReviewRound.ts'
import { usePublicGalleryFilter } from './composables/usePublicGalleryFilter.ts'
const PublicGalleryControls = defineAsyncComponent(() => import('./components/PublicGalleryControls.vue'))
const loadLightbox = () => import('./components/PublicLightbox.vue')
// A photo that cannot open must not leave the page without header and scrolling.
const PublicLightbox = defineAsyncComponent({ loader: loadLightbox, onError: (_error, retry, fail, attempts) => { if (attempts < 2) setTimeout(retry, 800); else { fail(); closeLightbox(); collaborationError.value = t('proofing_gallery', 'The photo could not be opened. Check your connection and try again.') } } })
const PublicLoadProblem = defineAsyncComponent(() => import('./components/PublicLoadProblem.vue'))
const PublicGalleryHeader = defineAsyncComponent(() => import('./components/PublicGalleryHeader.vue'))
const PublicGalleryOpener = defineAsyncComponent(() => import('./components/PublicGalleryOpener.vue'))
const PublicCompareLightTable = defineAsyncComponent(() => import('./components/PublicCompareLightTable.vue'))
const PublicStoryGallery = defineAsyncComponent(() => import('./components/PublicStoryGallery.vue'))
const PublicGuestDialog = defineAsyncComponent(() => import('./components/PublicGuestDialog.vue'))
const PublicSelectionThanks = defineAsyncComponent(() => import('./components/PublicSelectionThanks.vue'))
const PublicGalleryFilter = defineAsyncComponent(() => import('./components/PublicGalleryFilter.vue'))
const PublicCollaborationSheet = defineAsyncComponent(() => import('./components/PublicCollaborationSheet.vue'))
const PublicSelectionBar = defineAsyncComponent(() => import('./components/PublicSelectionBar.vue'))
const PublicGuestUploadBar = defineAsyncComponent(() => import('./components/PublicGuestUploadBar.vue'))
const PublicGalleryLoadMore = defineAsyncComponent(() => import('./components/PublicGalleryLoadMore.vue'))
const PublicEventAlbumGrid = defineAsyncComponent(() => import('./components/PublicEventAlbumGrid.vue')), virtualGridResolved = ref(false)
const PublicPhotoGrid = defineAsyncComponent(() => import('./components/PublicPhotoGrid.vue').then(module => {
	virtualGridResolved.value = true
	return module
}))

const props = defineProps<{
	gallery: PublicGallery
	/** Overrides public endpoint resolution, e.g. for the design preview iframe. */
	endpointResolver?: (path: string) => string
	/** Runs the real UI without guest persistence, polling or mutations. */
	staticPreview?: { scene: 'gallery' | 'photo' | 'slideshow' | 'metadata' }
}>()
const isStaticPreview = !!props.staticPreview, publicEndpoint = (path: string) => props.endpointResolver?.(path) ?? generateUrl(`/apps/proofing_gallery/public/${props.gallery.token}/${path}`)
let disposed = false
let collaborationFrame: number | undefined
const pageState = usePublicGalleryPage({
	initial: props.gallery.initialPage,
	url: (page, focusId) => publicEndpoint(pageQuery(page, focusId)),
	apply: async (payload, focusId, current) => { applyGalleryPage(payload); await nextTick(); if (current() && focusId) openPhotoFromLocation(focusId) },
})
const { load: loadPage, loading, error, rateLimited } = pageState
const items = computed(() => {
	const base = pageState.snapshot.value?.items ?? []
	return continuousScroll.value ? pageState.prependedItems.value.concat(base, pageState.appendedItems.value) : base
})
const story = computed(() => pageState.snapshot.value?.s ?? [])
const total = computed(() => pageState.snapshot.value?.total ?? 0)
const groups = computed(() => pageState.snapshot.value?.groups ?? {})
const indexState = computed(() => pageState.snapshot.value?.indexState ?? null)
const scope = computed(() => pageState.snapshot.value?.scope ?? null)
const settings = computed(() => pageState.snapshot.value?.gallery.settings ?? props.gallery.settings)
const title = computed(() => pageState.snapshot.value?.gallery.title ?? props.gallery.title)
const deliveryMode = computed(() => pageState.snapshot.value?.gallery.deliveryMode ?? props.gallery.deliveryMode ?? 'standard')
const accentColor = computed(() => settings.value.presentation.accentColor || '#E85D4A')
const { visitorPreference, effectiveTheme, setVisitorPreference } = usePublicAppearance(computed(() => settings.value.presentation.theme), accentColor, !isStaticPreview)
const appearancePreference = computed({ get: () => visitorPreference.value, set: setVisitorPreference })
const pageStyle = computed(() => publicGalleryThemeStyle(settings.value))

const pageCount = computed(() => pageState.snapshot.value?.pageCount ?? Math.max(1, Math.ceil(total.value / PUBLIC_GALLERY_PAGE_SIZE)))
const navigation = usePublicGalleryNavigation({
	token: props.gallery.token,
	settings,
	preview: isStaticPreview,
	collection: props.gallery.initialPage?.scope.viewMode === 'collection',
	pageCount,
	loadPage,
	openPhoto: openPhotoFromLocation,
	closePhoto: () => { activeIndex.value = null; activeOpener.value = null },
	closePanel: () => { activePanel.value = null },
	scrollToGrid,
	clearContinuation: () => { continuation.value = null; continueVisible.value = false },
})
const { currentPath, currentPage, search, sortBy, sortDirection, sortOverride, groupBy, layout, initialLocation, updateLocation, changeSort, resetSort, queueSearch, navigateToPage, upOneLevel, applyView, locationState } = navigation
const currentFolderName = computed(() => currentPath.value.split('/').at(-1) ?? '')
const folderBackLabel = computed(() => {
	const parent = currentPath.value.split('/').slice(0, -1)
	if (parent.length) return t('proofing_gallery', 'Back to {folder}', { folder: parent.at(-1) ?? '' })
	return deliveryMode.value === 'event' ? t('proofing_gallery', 'All albums') : t('proofing_gallery', 'All photos')
})
const continuousScroll = computed(() => !isStaticPreview && settings.value.navigation.browsingMode === 'scroll')
const storyCollection = computed(() => layout.value === 'story' && continuousScroll.value)
const visiblePageCount = computed(() => continuousScroll.value ? 1 : pageCount.value)
const gridLayout = computed(() => layout.value === 'story' ? 'grid' : layout.value)
const storyPhotoIds = computed(() => [...new Set(settings.value.presentation.story.sections.flatMap(section => section.mediaIds))])
const gridItems = computed(() => {
	if (layout.value !== 'story') return items.value
	// The story only places photos, so its subfolders always follow in the grid.
	const assigned = new Set(storyPhotoIds.value)
	return items.value.filter(item => item.folder || (storyCollection.value && !assigned.has(item.id)))
})
const mediaItems = computed(() => items.value.filter(item => !item.folder))
const eventAlbumRoot = computed(() => deliveryMode.value === 'event' && currentPath.value === '' && scope.value?.viewMode === 'folder'), openerTotalLabel = computed(() => eventAlbumRoot.value ? n('proofing_gallery', '%n album', '%n albums', total.value) : publicMediaCountLabel(mediaTotal.value ?? total.value, mediaItems.value))
const headerHeroUrl = computed(() => settings.value.presentation.heroFileId ? assetUrl('hero') : null)
const headerLogoUrl = computed(() => galleryHasLogo(settings.value.presentation) ? assetUrl('logo') : null)
const hero = usePublicHero({ settings, chosenHeroUrl: headerHeroUrl, live: () => !!props.gallery.initialPage?.gallery.liveUpdates })
const activeIndex = ref<number | null>(props.staticPreview?.scene && props.staticPreview.scene !== 'gallery' ? 0 : null)
const activeOpener = ref<HTMLElement | null>(null)
const renderedMedia = shallowRef<MediaItem[]>([])
const reviewMedia = computed(() => {
	if (!continuousScroll.value) return mediaItems.value
	const rendered = renderedMedia.value.filter(item => !item.folder)
	const active = activeIndex.value === null ? null : lightboxMediaItems.value[activeIndex.value]
	const visible = rendered.length ? rendered : mediaItems.value.slice(0, PUBLIC_GALLERY_PAGE_SIZE)
	return active ? [active, ...visible.filter(item => item.id !== active.id)] : visible
})
const { guest, collaboration, commentBadges, badgeError, refreshBadges, nonce, requestAsGuest, clearIdentity, joining, collaborationError, syncError, guestDialogOpen, initializeCollaboration, loadCollaboration, joinCollaboration, mutateCollaboration, cancelPendingMutation } = usePublicCollaboration({
	token: props.gallery.token,
	enabled: !isStaticPreview,
	settings,
	mediaItems: reviewMedia,
	badgeItems: computed(() => continuousScroll.value && renderedMedia.value.length ? renderedMedia.value : items.value.slice(0, 200)),
	endpoint: publicEndpoint,
	reloadPage: () => loadPage(currentPage.value),
})
const { review, linkEnded, refresh: refreshReview, openDraft, submit: submitReview } = usePublicReviewRound({ initial: props.gallery.review, enabled: !isStaticPreview, nonce, error: collaborationError, failed: computed(() => pageState.error.value || syncError.value), endpoint: publicEndpoint, request: requestAsGuest })
const { downloadIntent, discardedCount, keepCompared, sentMoment, selectedIds, selectionMode, discardedIds, undoDiscardSelection, discardSelection, forgetDiscardedSelection, compareOpen, compareItems, selectionMessage, savingSelection, saveSelection, toggleSelection, startSelectionMode, finishSelectionMode, openSelectionCompare, removeCompared } = usePublicSelection({
	token: props.gallery.token,
	preview: isStaticPreview,
	settings,
	mediaItems,
	mutate: mutateCollaboration,
	review: review.value.enabled ? { openDraft, submit: submitReview, refresh: refreshReview } : undefined,
	closePanel: () => { activePanel.value = null },
})
const { filter: galleryFilter, counts: filterCounts, apply: applyFilter, applyInViewer, marks, latestSelection } = usePublicGalleryFilter({ collaboration, viewing: computed(() => activeIndex.value !== null) }), shownGridItems = computed(() => applyFilter(gridItems.value))
const { busy: galleryDownloadBusy, error: galleryDownloadError, errorButtons, dismissError, preset: downloadPreset, watermark: downloadWatermark, gallerySummary, loadGallerySummary, downloadUrl, selectionUrl, startDownload, downloadSelection, downloadEntireGallery } = usePublicDownloads({ choosePhotos: () => startSelectionMode(true), endpoint: publicEndpoint, selectedIds, closePanel: () => { activePanel.value = null } })
const lightboxMediaItems = computed(() => {
	if (layout.value !== 'story') return applyInViewer(mediaItems.value)
	const loadedIds = new Set(mediaItems.value.map(item => item.id))
	const allMedia = mediaItems.value.concat(story.value.filter(item => !loadedIds.has(item.id)))
	if (!storyCollection.value) return allMedia
	const byId = new Map(allMedia.map(item => [item.id, item]))
	const curated = storyPhotoIds.value.map(id => byId.get(id)).filter(item => item !== undefined)
	return curated.concat(settings.value.presentation.story.showAllMedia ? gridItems.value.filter(item => !item.folder) : [])
})
const { updateAvailable } = usePublicLiveUpdates({
	snapshot: pageState.snapshot,
	preserveWindow: () => continuousScroll.value && (pageState.lastPage.value > currentPage.value || pageState.prependedItems.value.length > 0),
	enabled: () => !isStaticPreview && props.gallery.initialPage?.gallery.liveUpdates === true,
	busy: () => loading.value || appending.value || compareOpen.value,
	url: () => publicEndpoint(pageQuery(currentPage.value)),
	photoId: () => activeIndex.value === null ? null : lightboxMediaItems.value[activeIndex.value]?.id ?? null,
	applyVersions: page => { for (const id of pageState.refreshVersions(page)) delete mediaDimensions.value[id] },
	apply: (page, photoId) => {
		applyGalleryPage(page)
		const index = photoId === null ? -1 : lightboxMediaItems.value.findIndex(item => item.id === photoId)
		if (photoId !== null) activeIndex.value = index < 0 ? null : index
	},
})
const activePanel = ref<'menu' | 'view' | 'pages' | 'download' | 'selection' | null>(null)
const searchOpen = ref(search.value !== '')
const collaborationSheetOpen = ref(false), collaborationSheetLoaded = ref(false)
watch(collaborationSheetOpen, open => { if (open) collaborationSheetLoaded.value = true })
const { dimensions: mediaDimensions, itemRatio, rememberDimensions } = usePublicMediaDimensions()
// Panel mode changes only on phone-sized viewports. Narrow desktop windows keep
// centered dialogs and floating annotation controls instead of mobile sheets.
const mobileViewportQuery = window.matchMedia('(max-width: 520px)')
const mobileViewport = ref(mobileViewportQuery.matches)
const viewportWidth = ref(window.innerWidth)
// The gallery scrolls the document, not an inner element, so mobile browsers can hide their
// address bar while guests scroll. The grid and the load-more trigger follow the window.
const contentRef = ref<HTMLElement | null>(null)
const scrollElement = null
const pageSwipe = usePublicPageSwipe({ page: currentPage, pageCount, blocked: () => continuousScroll.value || loading.value || activeIndex.value !== null || compareOpen.value || activePanel.value !== null, navigate: page => void navigateToPage(page) })
const { openSendSelection, sendDraft, sendSelection } = usePublicSelectionSending({ guest, selectedCount: computed(() => selectedIds.value.length), openForm: () => { collaborationError.value = ''; setPanel('selection') }, join: joinCollaboration, save: saveSelection, startSelecting: startSelectionMode })
const { append, prepend, hasMore, hasPrevious, appending, appendError, prependError, mediaOffset, mediaTotal } = pageState
const { continuation, continueVisible, rememberPosition, onContentScroll, resumeViewing, restoring } = usePublicGalleryScroll({
	token: props.gallery.token,
	preview: isStaticPreview,
	enabled: continuousScroll,
	pageState,
	location: () => locationState(activeIndex.value === null ? null : lightboxMediaItems.value[activeIndex.value]?.id ?? null),
})
const showLoadMore = computed(() => continuousScroll.value && hasMore.value && (layout.value !== 'story' || settings.value.presentation.story.showAllMedia || eventAlbumRoot.value))
const currentView = computed(() => !restoring.value && search.value.trim() === (pageState.snapshot.value?.view?.search ?? ''))
const canLoadMore = computed(() => showLoadMore.value && currentView.value && activeIndex.value === null)
const lightboxPaging = computed(() => {
	if (!continuousScroll.value || (layout.value === 'story' && !settings.value.presentation.story.showAllMedia)) return undefined
	return {
		before: hasPrevious.value,
		after: hasMore.value,
		busy: appending.value,
		failedBefore: prependError.value,
		failedAfter: appendError.value,
		offset: storyCollection.value ? 0 : mediaOffset.value,
		total: storyCollection.value ? null : mediaTotal.value ?? null,
		load: (direction: -1 | 1) => currentView.value ? (direction === -1 ? prepend() : append()) : Promise.resolve(false),
	}
})
const downloadScope = computed(() => settings.value.delivery.downloadScope)
watch(activePanel, value => { if (value === 'download' && downloadScope.value === 'all') void loadGallerySummary() })
// Guests of an event share one link with strangers, so each sees only their own hearts; a client's party sees the counts.
const gridLikes = computed(() => {
	const likes = settings.value.mode === 'collaboration' && settings.value.review.likes && !lightboxSelection.value.enabled ? collaboration.value?.likes : undefined
	if (!likes || deliveryMode.value !== 'event') return likes
	return Object.fromEntries(Object.entries(likes).filter(([, like]) => like.mine).map(([id]) => [id, { count: 1, mine: true }]))
})
const delivered = computed(() => !!(pageState.snapshot.value?.gallery ?? props.gallery.initialPage?.gallery)?.delivered || !!review.value.completed)
const galleryStatus = computed(() => publicGalleryStatus({ delivered: delivered.value, canDownload: downloadScope.value !== 'none', review: review.value, sentAt: latestSelection.value?.createdAt ?? null }))
usePublicFocusReturn(searchOpen, activePanel)
const folderPhotoIds = computed(() => currentPath.value && visiblePageCount.value <= 1 && !hasMore.value ? mediaItems.value.map(item => item.id) : [])

function clearSearch() {
	search.value = ''
	queueSearch()
}

function focusSelectionBar() {
	document.getElementById('public-selection-bar')?.focus()
}
const galleryEmpty = computed(() => total.value === 0 && currentPath.value === '' && search.value.trim() === '')
const { uploadedCount, selectionBar, lightboxSelection, guestUploadBar, guestDialogPurpose, identifyForUpload } = usePublicBottomBars({
	preview: isStaticPreview,
	empty: galleryEmpty,
	token: props.gallery.token,
	settings,
	downloadScope,
	selectionMode,
	selectedIds,
	savingSelection,
	review,
	status: galleryStatus,
	guest,
	nonce,
	guestDialogOpen,
	request: requestAsGuest,
	hidden: computed(() => activeIndex.value !== null || compareOpen.value || eventAlbumRoot.value),
})
// An event's main link only lists shared albums; an empty one means guests need their personal link.
const liveUpdates = computed(() => !!props.gallery.initialPage?.gallery.liveUpdates)
const emptyState = computed(() => publicEmptyState({ event: deliveryMode.value === 'event', eventDelivery: props.gallery.initialPage?.gallery.eventDelivery, live: liveUpdates.value, folder: currentPath.value !== '', studio: settings.value.presentation.instanceStudioName, search: search.value, uploads: settings.value.delivery.guestUploads && !isStaticPreview, sent: uploadedCount.value }))
const galleryControls = usePublicGalleryControls({ total, currentPage, visiblePageCount, mobileViewport, activePanel, scope, sortOverride, settings, galleryEmpty, downloadScope, selectedIds, savingSelection, effectiveTheme, eventAlbumRoot, delivered, review, collaborationError })
const { tileGap, tileMinWidth, targetRowHeight, gridPlaceholderStyle } = usePublicGridGeometry({ settings, mobile: mobileViewport, width: viewportWidth, items: gridItems, layout: gridLayout, resolved: virtualGridResolved, ratio: itemRatio })
const leadPhotoId = computed(() => mediaItems.value[0]?.id)
const galleryHeader = useTemplateRef<{ openAppearance(): void }>('galleryHeader'), menuEvent = shallowRef<Event | null>(null)

// The gallery prop is immutable on the public page; the design preview
// iframe mutates it to stream unsaved settings changes into the app.
watch(() => props.gallery, gallery => {
	const page = gallery.initialPage
	if (!page) return
	pageState.replace(page)
	if (isStaticPreview) layout.value = settings.value.presentation.layout
}, { deep: true })

watch(() => props.staticPreview?.scene, async scene => { if (scene === 'gallery') await nextTick(); activeIndex.value = scene && scene !== 'gallery' && mediaItems.value.length > 0 ? 0 : null })

onMounted(async () => {
	window.addEventListener('scroll', onDocumentScroll, { passive: true })
	if (isStaticPreview) {
		mobileViewportQuery.addEventListener('change', onMobileViewportChange); window.addEventListener('resize', onViewportResize, { passive: true })
		return
	}
	await pageSwipe.attach(contentRef.value, () => disposed)
	if (disposed) return
	const initialMatches = matchesInitialGalleryPage(props.gallery.initialPage, { ...locationState(), photoId: initialLocation.photoId }, settings.value)
	if (initialMatches) deferCollaborationInitialization()
	else loadPage(currentPage.value, initialLocation.photoId).then(() => deferCollaborationInitialization())
	mobileViewportQuery.addEventListener('change', onMobileViewportChange)
	window.addEventListener('resize', onViewportResize, { passive: true })
})
onBeforeUnmount(() => {
	disposed = true
	window.cancelAnimationFrame(collaborationFrame ?? 0)
	mobileViewportQuery.removeEventListener('change', onMobileViewportChange)
	window.removeEventListener('resize', onViewportResize)
	window.removeEventListener('scroll', onDocumentScroll)
	document.documentElement.classList.remove('proofing-gallery-scroll-locked')
	pageSwipe.destroy()
})

// The open lightbox or comparison covers the gallery; the document behind it must not scroll.
watch(() => activeIndex.value !== null || compareOpen.value, locked => {
	document.documentElement.classList.toggle('proofing-gallery-scroll-locked', locked)
}, { immediate: true })

function onDocumentScroll() {
	onContentScroll(window.scrollY)
	hero.trackScroll(window.scrollY)
}

function onMobileViewportChange(event: MediaQueryListEvent) {
	mobileViewport.value = event.matches
	if (!event.matches) activePanel.value = null
}

function onViewportResize() { viewportWidth.value = window.innerWidth }

function setPanel(panel: typeof activePanel.value) { activePanel.value = panel }

function deferCollaborationInitialization() {
	if (disposed) return
	window.cancelAnimationFrame(collaborationFrame ?? 0)
	setTimeout(() => { if (!disposed) loadLightbox().catch(() => {}) }, 2500)
	collaborationFrame = requestAnimationFrame(() => {
		if (!disposed) collaborationFrame = requestAnimationFrame(() => initializeCollaboration())
	})
}

function pageQuery(page: number, focusId: number | null = null) {
	return publicGalleryPageQuery({ limit: PUBLIC_GALLERY_PAGE_SIZE, page, path: currentPath.value, search: search.value, sortBy: sortOverride.value ? sortBy.value : '', sortDirection: sortOverride.value ? sortDirection.value : '', groupBy: groupBy.value, focusId })
}

function applyGalleryPage(payload: PublicGalleryPage) {
	const activeId = activeIndex.value === null ? null : lightboxMediaItems.value[activeIndex.value]?.id
	pageState.replace(payload)
	navigation.synchronize(payload)
	if (activeId !== undefined && activeId !== null) {
		const index = lightboxMediaItems.value.findIndex(item => item.id === activeId)
		activeIndex.value = index < 0 ? null : index
	}
	if (collaboration.value !== null && settings.value.mode === 'collaboration') void loadCollaboration()
}

const shareNotice = ref(false)
async function shareGallery() {
	const { sharePublicGallery } = await import('./domain/publicGalleryActions.ts')
	shareNotice.value = await sharePublicGallery(title.value)
}

async function navigateToPageAfterRefresh() {
	await loadPage(currentPage.value)
	await nextTick()
	scrollToGrid()
}

function continueViewing() {
	return resumeViewing(async (saved, scroll) => {
		if (saved.path !== currentPath.value || saved.page !== currentPage.value) {
			currentPath.value = saved.path; currentPage.value = saved.page
			updateLocation('replace', saved.fileId)
			await loadPage(saved.page, continuousScroll.value ? null : saved.fileId)
		}
		await scroll()
		const index = mediaItems.value.findIndex(item => item.id === saved.fileId)
		if (index >= 0) activeIndex.value = index
	})
}

function scrollToGrid(behavior: ScrollBehavior = 'smooth') {
	const grid = document.querySelector<HTMLElement>(currentPath.value ? '.public-gallery__summary' : '.media-grid-shell, .event-albums, .story-gallery')
	if (!grid) return
	// The sticky header covers the top of the document; the grid starts below it.
	const header = document.querySelector<HTMLElement>('.gallery-app-header')
	const top = grid.getBoundingClientRect().top + window.scrollY - (header?.offsetHeight ?? 0) - 12
	window.scrollTo({ top: Math.max(0, top), behavior })
}

// The source ETag versions every preview URL: a replaced file gets a new URL, an unchanged one stays cached.
function previewUrl(item: Pick<MediaItem, 'id'> & Partial<Pick<MediaItem, 'etag'>>, width = 900, height = 900, mode: 'cover' | 'fit' = 'cover'): string {
	return publicEndpoint(publicPreviewPath(item.id, item.etag ?? lightboxMediaItems.value.find(media => media.id === item.id)?.etag, width, height, mode))
}
const tilePreviewUrl = (item: MediaItem) => previewUrl(item, 900, 900, 'fit')
const streamUrl = (item: MediaItem) => publicEndpoint(`media/${item.id}/stream`)

function assetUrl(kind: 'logo' | 'hero'): string {
	// The hero arrives uncropped and large enough for tall phone screens; the focus point crops it on screen.
	return publicEndpoint(`asset/${kind}${kind === 'hero' ? `?v=${settings.value.presentation.heroFileId}&x=2400&y=2400&mode=fit` : ''}`)
}

const initialFeedback = ref(false)
function openItem(item: MediaItem, event?: MouseEvent, feedback = false) {
	initialFeedback.value = feedback
	activePanel.value = null
	if (selectionMode.value && !item.folder && !feedback) {
		toggleSelection(item)
		return
	}
	if (!item.folder) {
		activeOpener.value = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null
		activeIndex.value = lightboxMediaItems.value.findIndex(media => media.id === item.id)
		rememberPosition(window.scrollY, item.id)
		if (!isStaticPreview) updateLocation('push', item.id)
		return
	}
	currentPath.value = item.relativePath ?? [currentPath.value, item.name].filter(Boolean).join('/')
	currentPage.value = 1
	updateLocation('push')
	void loadPage(1).then(async () => { await nextTick(); scrollToGrid('instant') })
}

function openPhotoFromLocation(fileId: number) {
	initialFeedback.value = false
	const index = lightboxMediaItems.value.findIndex(item => item.id === fileId)
	if (index >= 0) activeIndex.value = index
}

function onLightboxActive(item: MediaItem) {
	if (activeIndex.value === null) return
	activeIndex.value = lightboxMediaItems.value.findIndex(media => media.id === item.id)
	if (!navigation.applyingHistory.value) updateLocation('replace', item.id)
}

function closeLightbox() {
	const viewed = activeIndex.value === null ? undefined : lightboxMediaItems.value[activeIndex.value]?.id
	navigation.closePhotoEntry()
	activeIndex.value = null
	if (viewed !== undefined) void nextTick(() => document.querySelector(`[data-media-id="${viewed}"]`)?.scrollIntoView({ block: 'nearest' }))
	activeOpener.value = null
}

</script>

<template>
	<IonApp class="public-gallery-app"
		:class="[
			`public-gallery-app--theme-${effectiveTheme}`,
			{ 'ion-palette-dark': effectiveTheme === 'dark' },
		]"
		:style="pageStyle">
		<IonPage>
			<!-- The selection bar comes last in the DOM; keyboard users reach it without tabbing through every photo. -->
			<a v-if="activeIndex === null && !compareOpen && !eventAlbumRoot && (selectionBar.selecting || selectionBar.canSave)"
				class="public-skip-link"
				href="#public-selection-bar"
				@click.prevent="focusSelectionBar">{{ t('proofing_gallery', 'Skip to selection') }}</a>
			<PublicGalleryHeader v-if="activeIndex === null && !compareOpen"
				ref="galleryHeader"
				v-model:search="search"
				v-model:appearance="appearancePreference"
				v-bind="hero.headerBindings(searchOpen || selectionMode)"
				:title="title"
				:title-mode="galleryTitleMode(settings.presentation)"
				:studio-name="settings.presentation.instanceStudioName"
				:logo-url="headerLogoUrl"
				:page="currentPage"
				:page-count="visiblePageCount"
				:searching="searchOpen"
				:selection-mode="selectionMode"
				:selected-count="selectedIds.length"
				:can-download="!galleryEmpty && downloadScope !== 'none'"
				:delivery-leads="galleryStatus?.tone === 'delivery'"
				:can-search="!galleryEmpty"
				:can-compare="settings.mode === 'collaboration' && selectedIds.length >= 2"
				:collaboration="settings.mode === 'collaboration'"
				:configured-theme="settings.presentation.theme"
				:effective-theme="effectiveTheme"
				:search-target="eventAlbumRoot ? 'albums' : 'photos'"
				@search="queueSearch"
				@toggle-search="searchOpen = !searchOpen"
				@download="setPanel('download')"
				@compare="openSelectionCompare"
				@more="menuEvent = $event; setPanel('menu')"
				@pages="setPanel('pages')"
				@navigate="navigateToPage"
				@collaboration="collaborationSheetOpen = true"
				@finish-selection="finishSelectionMode"
				@clear-selection="discardSelection" />
			<main ref="contentRef"
				class="public-gallery-content"
				:class="{ 'public-gallery-content--under-header': hero.overlay.value }">
				<div
					class="public-gallery"
					:class="[
						`public-gallery--theme-${effectiveTheme}`,
						`public-gallery--motion-${settings.presentation.motionPreset}`,
						`public-gallery--layout-${layout}`,
						`public-gallery--tiles-${settings.presentation.tileSize}`,
						`public-gallery--gap-${settings.presentation.tileGap}`,
						`public-gallery--radius-${settings.presentation.tileRadius}`,
					]"
					:style="pageStyle">
					<PublicGalleryOpener
						:title="title"
						:total="total"
						:total-label="openerTotalLabel"
						:live="liveUpdates"
						:settings="settings"
						v-bind="hero.openerBindings.value"
						:status="galleryStatus"
						@continue="scrollToGrid()"
						@download="downloadScope === 'all' ? downloadEntireGallery() : setPanel('download')" />
					<PublicKioskPhotoNotice :endpoint="publicEndpoint" :enabled="!isStaticPreview" />
					<div v-if="continueVisible" class="continuation-banner" role="status">
						<span>{{ t('proofing_gallery', 'Continue where you left off?') }}</span>
						<button type="button" @click="continueViewing">
							{{ t('proofing_gallery', 'Continue viewing') }}
						</button>
						<button type="button" :aria-label="t('proofing_gallery', 'Dismiss')" @click="continueVisible = false">
							×
						</button>
					</div>

					<div v-else-if="updateAvailable" class="continuation-banner" role="status">
						<button type="button" @click="navigateToPageAfterRefresh">
							{{ liveUpdates ? t('proofing_gallery', 'Show new photos') : t('proofing_gallery', 'Refresh gallery') }}
						</button>
					</div>

					<section class="public-gallery__content" :aria-busy="loading">
						<BadgeRetry v-if="badgeError" @retry="refreshBadges" />
						<p v-if="(collaborationError || syncError) && !linkEnded && activePanel !== 'selection' && !guestDialogOpen" class="collaboration-error" role="status">
							{{ collaborationError || syncError }}
						</p>
						<PublicGalleryControls
							key="gallery-chrome"
							v-model:sort-by="sortBy"
							v-model:sort-direction="sortDirection"
							v-model:group-by="groupBy"
							v-model:layout="layout"
							v-model:selection-message="selectionMessage"
							v-model:download-preset="downloadPreset"
							v-model:download-watermark="downloadWatermark"
							v-bind="{ ...galleryControls, gallerySummary, askIdentity: !guest && !isStaticPreview }"
							:saving-selection="savingSelection || joining"
							:viewer="gallery.viewer"
							:selection-previews="selectedIds.slice(0, mobileViewport ? 5 : 8).map(id => previewUrl({ id }, 160, 160))"
							:menu-event="menuEvent"
							:hide-chrome="activeIndex !== null || compareOpen"
							:folder-photos="folderPhotoIds.length"
							@apply="applyView"
							@sort-change="changeSort"
							@reset-sort="resetSort"
							@navigate="navigateToPage"
							@update:panel="setPanel"
							@start-selection="startSelectionMode"
							@select-downloads="startSelectionMode(true)"
							@download-gallery="downloadEntireGallery"
							@download-folder="downloadSelection(selectionUrl('download/selection', folderPhotoIds), folderPhotoIds.length)"
							@download-selection="downloadSelection(selectionUrl('download/selection'))"
							@contact-sheet="startDownload(selectionUrl('contact-sheet'), true)"
							@compare-selection="openSelectionCompare"
							@save-selection="sendSelection"
							@share="shareGallery"
							@appearance="galleryHeader?.openAppearance()" />

						<nav v-if="currentPath" class="public-gallery__summary" :aria-label="t('proofing_gallery', 'Folder navigation')">
							<button type="button" class="public-gallery__back" @click="upOneLevel">
								<span aria-hidden="true">←</span> {{ folderBackLabel }}
							</button>
							<h2 class="public-gallery__folder">
								{{ currentFolderName }}
							</h2>
						</nav>
						<PublicGalleryFilter v-if="!linkEnded && settings.mode === 'collaboration' && !eventAlbumRoot" v-model="galleryFilter" :counts="filterCounts" />
						<div v-if="groupBy !== 'none' && Object.keys(groups).length" class="gallery-group-summary" :aria-label="t('proofing_gallery', 'Gallery groups')">
							<span v-for="(count, group) in groups" :key="group">
								<strong>{{ groupLabel(group) }}</strong>{{ count }}
							</span>
						</div>
						<p v-if="indexState?.limitReached" class="gallery-index-warning" role="status">
							{{ t('proofing_gallery', 'This recursive gallery reached its media index limit. Ask the gallery owner to raise the limit or narrow the link scope.') }}
						</p>
						<p v-else-if="scope?.viewMode === 'recursive' && indexState?.state === 'unindexed'" class="gallery-index-warning" role="status">
							{{ t('proofing_gallery', 'This recursive gallery is still being indexed. Reload shortly or ask the gallery owner to rebuild the media index.') }}
						</p>
						<div v-if="loading" class="public-gallery__skeleton" :aria-label="t('proofing_gallery', 'Loading gallery')">
							<span v-for="index in 12" :key="index" />
						</div>

						<PublicLoadProblem v-else-if="linkEnded || error" v-bind="{ linkEnded, rateLimited }" @retry="loadPage(currentPage).then(() => focusRegion('.media-tile__open'))" />
						<p v-else-if="galleryFilter !== 'all' && items.length && !shownGridItems.length" class="public-gallery__message" role="status">
							{{ t('proofing_gallery', 'None of these photos are on this page. Try another page or folder.') }}
						</p>
						<PublicEmptyMessage v-else-if="items.length === 0"
							v-bind="emptyState"
							:live="liveUpdates"
							:searching="!!search.trim()"
							:contact-href="deliveryMode === 'event' ? gallery.studioContact : null"
							:link-request-token="gallery.initialPage?.gallery.eventDelivery?.linkRequest && !isStaticPreview ? gallery.token : null"
							:studio="settings.presentation.instanceStudioName"
							@clear-search="clearSearch" />

						<PublicEventAlbumGrid v-else-if="eventAlbumRoot"
							v-bind="{ items, commentBadges }"
							:preview-url="previewUrl"
							@open="openItem" />

						<template v-else>
							<PublicStoryGallery
								v-if="layout === 'story'"
								:sections="settings.presentation.story.sections"
								:show-all-media="settings.presentation.story.showAllMedia && !storyCollection"
								:show-filenames="settings.presentation.showFilenames"
								:items="lightboxMediaItems"
								:preview-url="previewUrl"
								:selecting="selectionMode"
								:selected-ids="selectedIds"
								@open="openItem" />

							<div v-if="layout !== 'story' || (settings.presentation.story.showAllMedia && gridItems.length)"
								class="media-grid-shell"
								:style="gridPlaceholderStyle">
								<h2 v-if="storyCollection">
									{{ t('proofing_gallery', 'All photos') }}
								</h2>
								<PublicPhotoGrid
									:items="shownGridItems"
									:layout="gridLayout"
									:min-item-width="tileMinWidth"
									:target-row-height="targetRowHeight"
									:gap="tileGap"
									:dimensions="mediaDimensions"
									:scroll-element="scrollElement"
									:track-visible="continuousScroll && settings.mode === 'collaboration'"
									:lead-photo-id="leadPhotoId"
									:continuous="continuousScroll"
									:show-filenames="settings.presentation.showFilenames"
									:grouped="groupBy !== 'none'"
									v-bind="{ marks, ...(galleryFilter === 'all' && { offset: mediaOffset, photoTotal: total }) }"
									:likes="gridLikes"
									:comment-badges="commentBadges"
									:selected-ids="selectedIds"
									:selecting="selectionMode"
									:preview-url="tilePreviewUrl"
									@open="openItem"
									@select="toggleSelection"
									@dimensions="rememberDimensions"
									@visible-items="renderedMedia = $event" />
							</div>
						</template>
						<PublicGalleryLoadMore v-if="showLoadMore && !loading && !error"
							:scroll-element="scrollElement"
							:enabled="canLoadMore"
							:loading="appending"
							:failed="appendError"
							@load="append" />
					</section>

					<PublicCollaborationSheet v-if="settings.mode === 'collaboration' && collaborationSheetLoaded"
						:open="collaborationSheetOpen"
						:mobile="mobileViewport"
						:guest="guest"
						:review="review"
						:nonce="nonce"
						:token="gallery.token"
						:private-feedback="collaboration?.policy.visibility === 'private'"
						:allow-uploads="settings.delivery.guestUploads"
						:request="requestAsGuest"
						@dismiss="collaborationSheetOpen = false"
						@identify="guestDialogOpen = true"
						@deleted="clearIdentity(); collaborationSheetOpen = false"
						@choose="collaborationSheetOpen = false; startSelectionMode()"
						@send="collaborationSheetOpen = false; sendDraft()" />

					<PublicSelectionThanks v-if="sentMoment"
						:open="sentMoment !== null"
						:count="sentMoment.count"
						:cover-url="previewUrl({ id: sentMoment.coverId }, 900, 900, 'cover')"
						:studio-name="settings.presentation.instanceStudioName"
						@close="sentMoment = null; focusRegion('#public-selection-bar')" />
					<PublicGuestDialog :open="guestDialogOpen"
						:purpose="guestDialogPurpose"
						:joining="joining"
						:error="collaborationError"
						:viewer="gallery.viewer"
						@dismiss="cancelPendingMutation"
						@submit="joinCollaboration" />

					<PublicLightbox
						v-if="activeIndex !== null"
						:media-items="lightboxMediaItems"
						:paging="lightboxPaging"
						:more-pages="visiblePageCount > 1"
						:initial-index="activeIndex"
						:initial-element="activeOpener"
						:settings="settings"
						:collaboration="collaboration"
						:dimensions="mediaDimensions"
						:initial-feedback="initialFeedback"
						:mutation-error="collaborationError"
						:mutate="mutateCollaboration"
						:preview-url="previewUrl"
						:stream-url="streamUrl"
						:download-url="downloadUrl"
						:preview-scene="staticPreview?.scene"
						:page-overlay-open="guestDialogOpen"
						:selection="lightboxSelection"
						@toggle-select="item => { if (!selectionMode) startSelectionMode(); toggleSelection(item) }"
						@active-change="onLightboxActive"
						@close="closeLightbox" />
					<PublicCompareLightTable v-if="settings.mode === 'collaboration' && compareOpen"
						:items="compareItems"
						:show-filenames="settings.presentation.showFilenames"
						:preview-url="previewUrl"
						@remove="removeCompared"
						@keep="keepCompared"
						@close="compareOpen = false" />
					<IonLoading :is-open="galleryDownloadBusy" css-class="proofing-public-overlay public-gallery-loading" :message="t('proofing_gallery', 'Preparing gallery download…')" />
					<IonAlert
						:is-open="galleryDownloadError !== ''"
						css-class="proofing-public-overlay public-gallery-alert"
						:header="t('proofing_gallery', 'Download unavailable')"
						:message="galleryDownloadError"
						:buttons="errorButtons"
						@did-dismiss="dismissError" />
					<IonToast :is-open="shareNotice"
						css-class="proofing-public-overlay"
						:duration="3000"
						:message="t('proofing_gallery', 'Link copied')"
						@did-dismiss="shareNotice = false" />
					<IonToast
						:is-open="discardedIds.length > 0 && !activePanel && activeIndex === null && !collaborationSheetOpen"
						css-class="proofing-public-overlay public-selection-undo"
						position="bottom"
						position-anchor="public-selection-bar"
						:duration="8000"
						:message="n('proofing_gallery', 'Selection of %n photo discarded', 'Selection of %n photos discarded', discardedCount)"
						:buttons="[{ text: t('proofing_gallery', 'Undo'), role: 'undo', handler: undoDiscardSelection }]"
						@did-dismiss="forgetDiscardedSelection" />
				</div>
			</main>
			<PublicSelectionBar v-if="!linkEnded && activeIndex === null && !compareOpen && !eventAlbumRoot"
				v-bind="{ ...selectionBar, downloadIntent }"
				@start="startSelectionMode(); focusRegion('#public-selection-bar')"
				@save="openSendSelection"
				@send-draft="sendDraft"
				@download="setPanel('download')" />
			<PublicGuestUploadBar v-if="guestUploadBar && !linkEnded"
				v-show="activeIndex === null && !compareOpen && !eventAlbumRoot"
				v-bind="guestUploadBar"
				@identify="identifyForUpload"
				@sent="uploadedCount = $event" />
		</IonPage>
	</IonApp>
</template>

<style scoped src="./styles/PublicApp.css"></style>
