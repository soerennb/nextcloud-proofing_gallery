<script setup lang="ts">
import { n, t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import { calculateMediaLayout } from './domain/mediaGridLayout.ts'
import { mergeCollaborationState } from './domain/collaboration.ts'
import { PUBLIC_GALLERY_PAGE_SIZE, readPublicGalleryLocation, writePublicGalleryLocation } from './domain/publicGalleryNavigation.ts'
import { continuationStorageKey, loadPublicGalleryCompareIds, loadPublicGalleryContinuation, loadPublicGallerySavedView, viewStorageKey } from './domain/publicGalleryPreferences.ts'
import type { CollaborationState, GuestIdentity, MediaItem, PublicGallery, PublicGalleryPage } from './publicTypes.ts'
const PublicGalleryControls = defineAsyncComponent(() => import('./components/PublicGalleryControls.vue'))
const PublicLightbox = defineAsyncComponent(() => import('./components/PublicLightbox.vue'))
const PublicGalleryHeader = defineAsyncComponent(() => import('./components/PublicGalleryHeader.vue'))
const PublicCompareLightTable = defineAsyncComponent(() => import('./components/PublicCompareLightTable.vue'))
const PublicStoryGallery = defineAsyncComponent(() => import('./components/PublicStoryGallery.vue'))
const PublicGuestIdentity = defineAsyncComponent(() => import('./components/PublicGuestIdentity.vue'))
const PublicReviewBar = defineAsyncComponent(() => import('./components/PublicReviewBar.vue'))
const ProgressiveImage = defineAsyncComponent(() => import('./components/ProgressiveImage.vue'))
const PublicMediaListDetails = defineAsyncComponent(() => import('./components/PublicMediaListDetails.vue'))
const virtualGridResolved = ref(false)
const VirtualMediaGrid = defineAsyncComponent(() => import('./components/VirtualMediaGrid.vue').then(module => {
	virtualGridResolved.value = true
	return module
}))

const props = defineProps<{ gallery: PublicGallery }>()
const items = ref<MediaItem[]>(props.gallery.initialPage?.items ?? [])
const total = ref(props.gallery.initialPage?.total ?? 0)
const loading = ref(!props.gallery.initialPage)
const error = ref(false)
const currentPath = ref(props.gallery.initialPage?.path ?? '')
const groups = ref(props.gallery.initialPage?.groups ?? {})
const indexState = ref(props.gallery.initialPage?.indexState ?? null)
const scope = ref(props.gallery.initialPage?.scope ?? null)
const settings = ref(props.gallery.initialPage?.gallery.settings ?? props.gallery.settings)
const title = ref(props.gallery.initialPage?.gallery.title ?? props.gallery.title)
const selectedItems = computed(() => mediaItems.value.filter(item => selectedIds.value.includes(item.id)))
const canDownloadSelection = computed(() => ['selection', 'all'].includes(
	settings.value.delivery?.downloadScope ?? (settings.value.allowDownloads ? 'all' : 'none'),
))
const pageStyle = computed(() => ({
	'--gallery-accent': settings.value.appearance.accentColor,
	'--hero-focus': `${settings.value.appearance.heroFocusX}% ${settings.value.appearance.heroFocusY}%`,
}))
const mediaItems = computed(() => items.value.filter(item => !item.folder))
const headerHeroUrl = computed(() => settings.value.presentation.heroFileId
	? assetUrl('hero')
	: null)
const headerLogoUrl = computed(() => settings.value.presentation.logoFileId || settings.value.presentation.instanceLogoAssetId
	? assetUrl('logo')
	: null)
const activeIndex = ref<number | null>(null)
const activeOpener = ref<HTMLElement | null>(null)
const selectedIds = ref<number[]>([])
const compareIds = ref<number[]>(loadPublicGalleryCompareIds(props.gallery.token))
const compareOpen = ref(false)
const compareItems = computed(() => compareIds.value.map(id => mediaItems.value.find(item => item.id === id)).filter((item): item is MediaItem => Boolean(item)))
let collaborationTimer: number | undefined
const guest = ref<GuestIdentity | null>(null)
const [guestName, guestEmail] = [ref(''), ref('')]
const joining = ref(false)
const collaboration = ref<CollaborationState | null>(null)
const collaborationHydratedIds = new Set<number>()
const collaborationError = ref('')
const [selectionName, selectionMessage] = [ref(''), ref('')]
const savingSelection = ref(false)
const guestDialogOpen = ref(false)
const pendingMutation = ref<{ path: string; method: 'POST' | 'PUT' | 'DELETE'; body?: unknown } | null>(null)
const review = ref(props.gallery.review ?? { enabled: false, dueDate: null, current: null })
const savedView = loadPublicGallerySavedView(props.gallery.token)
const savedLayout = localStorage.getItem(`proofing-gallery-layout:${props.gallery.token}`)
const fallbackLayout = (
	savedView?.layout === 'grid' || savedView?.layout === 'masonry' || savedView?.layout === 'list' || savedView?.layout === 'story'
		? savedView.layout
		: savedLayout === 'grid' || savedLayout === 'masonry' || savedLayout === 'list' || savedLayout === 'story'
			? savedLayout
			: settings.value.presentation?.layout ?? settings.value.appearance.layout ?? 'grid'
)
const initialLocation = readPublicGalleryLocation(new URL(window.location.href), {
	search: savedView?.search ?? '',
	sortBy: savedView?.sortBy ?? settings.value.navigation?.sortBy ?? 'name',
	sortDirection: savedView?.sortDirection ?? settings.value.navigation?.sortDirection ?? 'asc',
	groupBy: savedView?.groupBy === 'folder' && !settings.value.navigation?.recursive
		? settings.value.navigation?.groupBy ?? 'none'
		: savedView?.groupBy ?? settings.value.navigation?.groupBy ?? 'none',
	layout: fallbackLayout,
})
currentPath.value = initialLocation.path
const search = ref(initialLocation.search)
const sortBy = ref(initialLocation.sortBy)
const sortDirection = ref(initialLocation.sortDirection)
const groupBy = ref(initialLocation.groupBy)
const layout = ref<'grid' | 'masonry' | 'list' | 'story'>(initialLocation.layout)
const currentPage = ref(initialLocation.page)
const pageCount = ref(props.gallery.initialPage?.pageCount ?? Math.max(1, Math.ceil(total.value / PUBLIC_GALLERY_PAGE_SIZE)))
const activePanel = ref<'search' | 'view' | 'pages' | 'download' | null>(null)
const bottomBarHidden = ref(sessionStorage.getItem(`proofing-gallery-bar:${props.gallery.token}`) === 'hidden')
const bottomBarManual = ref(bottomBarHidden.value)
const mediaDimensions = ref<Record<number, { width: number; height: number }>>({})
const mobileViewportQuery = window.matchMedia('(max-width: 640px)')
const mobileViewport = ref(mobileViewportQuery.matches)
const viewportWidth = ref(window.innerWidth)
const nonce = ref(sessionStorage.getItem(`proofing-gallery-nonce:${props.gallery.token}`) ?? '')
let searchTimer: number | undefined
let scrollTimer: number | undefined
let lastScrollY = window.scrollY
let scrollIntent = 0
let applyingHistory = false
const continuation = ref(loadPublicGalleryContinuation(props.gallery.token))
const continueVisible = ref(Boolean(continuation.value && continuation.value.scrollY > 240))
let pageController: AbortController | undefined
const activeFilterCount = computed(() => Number(groupBy.value !== 'none') + Number(layout.value !== 'grid'))
const downloadScope = computed(() => settings.value.delivery?.downloadScope ?? (settings.value.allowDownloads ? 'all' : 'none'))
function galleryControlProps() {
	return {
		total: total.value,
		page: currentPage.value,
		pageCount: pageCount.value,
		mobile: mobileViewport.value,
		panel: activePanel.value,
		barHidden: bottomBarHidden.value,
		activeFilterCount: activeFilterCount.value,
		canFolderGroup: scope.value?.viewMode === 'recursive',
		hasStory: Boolean(settings.value.presentation.story.sections.length),
		downloadScope: downloadScope.value,
		selectedCount: selectedIds.value.length,
		contactSheet: settings.value.delivery?.contactSheet !== false,
	}
}
const tileGap = computed(() => settings.value.presentation?.tileGap === 'tight' ? 2 : settings.value.presentation?.tileGap === 'wide' ? 16 : 8)
const tileMinWidth = computed(() => settings.value.presentation?.tileSize === 'large' ? 320 : settings.value.presentation?.tileSize === 'small' ? 170 : 230)
const targetRowHeight = computed(() => settings.value.presentation?.tileSize === 'large' ? 280 : settings.value.presentation?.tileSize === 'small' ? 150 : 210)
const gridPlaceholderStyle = computed(() => {
	if (virtualGridResolved.value) return undefined
	const horizontalPadding = Math.max(8, Math.min(viewportWidth.value * 0.02, 28)) * 2
	const available = Math.max(1, viewportWidth.value - horizontalPadding)
	const grid = calculateMediaLayout({
		containerWidth: available,
		aspectRatios: items.value.map(itemRatio),
		mode: layout.value === 'story' ? 'grid' : layout.value,
		minItemWidth: tileMinWidth.value,
		gap: tileGap.value,
		targetRowHeight: targetRowHeight.value,
		listRowHeight: mobileViewport.value ? 132 : 172,
		singleColumn: mobileViewport.value,
	})
	return { minHeight: `${grid.totalHeight}px` }
})

watch([layout, sortBy, sortDirection, groupBy, search], () => {
	localStorage.setItem(viewStorageKey(props.gallery.token), JSON.stringify({
		layout: layout.value,
		sortBy: sortBy.value,
		sortDirection: sortDirection.value,
		groupBy: groupBy.value,
		search: search.value,
	}))
})

onMounted(() => {
	const initialPage = props.gallery.initialPage
	const initialMatches = initialPage
		&& currentPage.value === (initialPage.page ?? 1)
		&& currentPath.value === initialPage.path
		&& !savedView
		&& !initialLocation.photoId
	if (initialMatches) deferCollaborationInitialization()
	else loadPage(currentPage.value, initialLocation.photoId).then(() => deferCollaborationInitialization())
	document.addEventListener('visibilitychange', onVisibilityChange)
	mobileViewportQuery.addEventListener('change', onMobileViewportChange)
	window.addEventListener('resize', onViewportResize, { passive: true })
	window.addEventListener('scroll', onWindowScroll, { passive: true })
	window.addEventListener('popstate', onHistoryChange)
})
onBeforeUnmount(() => {
	document.removeEventListener('visibilitychange', onVisibilityChange)
	mobileViewportQuery.removeEventListener('change', onMobileViewportChange)
	window.removeEventListener('resize', onViewportResize)
	window.clearInterval(collaborationTimer)
	window.clearTimeout(searchTimer)
	window.clearTimeout(scrollTimer)
	window.removeEventListener('scroll', onWindowScroll)
	window.removeEventListener('popstate', onHistoryChange)
	pageController?.abort()
})

function onMobileViewportChange(event: MediaQueryListEvent) {
	mobileViewport.value = event.matches
	if (!event.matches) {
		activePanel.value = null
		bottomBarHidden.value = false
	}
}

function onViewportResize() {
	viewportWidth.value = window.innerWidth
}

function locationState(photoId: number | null = null) {
	return {
		page: currentPage.value,
		path: currentPath.value,
		search: search.value,
		sortBy: sortBy.value,
		sortDirection: sortDirection.value,
		groupBy: groupBy.value,
		layout: layout.value,
		photoId,
	}
}

function updateLocation(mode: 'push' | 'replace', photoId: number | null = null, state: Record<string, unknown> = {}) {
	const url = writePublicGalleryLocation(new URL(window.location.href), locationState(photoId))
	window.history[mode === 'push' ? 'pushState' : 'replaceState'](state, '', url)
}

async function onHistoryChange() {
	applyingHistory = true
	activePanel.value = null
	const location = readPublicGalleryLocation(new URL(window.location.href), locationState())
	const reload = location.page !== currentPage.value
		|| location.path !== currentPath.value
		|| location.search !== search.value
		|| location.sortBy !== sortBy.value
		|| location.sortDirection !== sortDirection.value
		|| location.groupBy !== groupBy.value
	currentPage.value = location.page
	currentPath.value = location.path
	search.value = location.search
	sortBy.value = location.sortBy
	sortDirection.value = location.sortDirection
	groupBy.value = location.groupBy
	layout.value = location.layout
	if (reload) await loadPage(location.page, location.photoId)
	else if (location.photoId) openPhotoFromLocation(location.photoId)
	else {
		activeIndex.value = null
		activeOpener.value = null
	}
	applyingHistory = false
}

function setPanel(panel: 'search' | 'view' | 'pages' | 'download' | null) {
	if (panel === null && activePanel.value !== null && window.history.state?.proofingGalleryPanel) {
		window.history.back()
		return
	}
	activePanel.value = panel
	if (panel !== null) {
		bottomBarHidden.value = false
		if (!window.history.state?.proofingGalleryPanel) window.history.pushState({ proofingGalleryPanel: panel }, '', window.location.href)
	}
}

function toggleBottomBar() {
	if (bottomBarHidden.value) {
		bottomBarManual.value = false
		bottomBarHidden.value = false
		sessionStorage.removeItem(`proofing-gallery-bar:${props.gallery.token}`)
	} else {
		bottomBarManual.value = true
		bottomBarHidden.value = true
		sessionStorage.setItem(`proofing-gallery-bar:${props.gallery.token}`, 'hidden')
	}
}

function deferCollaborationInitialization() {
	requestAnimationFrame(() => requestAnimationFrame(() => initializeCollaboration()))
}

async function loadPage(page: number, focusId: number | null = null) {
	pageController?.abort()
	const controller = new AbortController()
	pageController = controller
	loading.value = true
	try {
		const query = new URLSearchParams({
			limit: String(PUBLIC_GALLERY_PAGE_SIZE),
			page: String(Math.max(1, page)),
			path: currentPath.value,
			search: search.value,
			sortBy: sortBy.value,
			sortDirection: sortDirection.value,
			groupBy: groupBy.value,
		})
		if (focusId) query.set('focusId', String(focusId))
		const response = await fetch(publicEndpoint(`gallery?${query}`), {
			credentials: 'same-origin',
			headers: { Accept: 'application/json' },
			signal: controller.signal,
		})
		if (!response.ok) {
			throw new Error('Gallery request failed')
		}
		const payload = await response.json() as PublicGalleryPage
		applyGalleryPage(payload)
		await nextTick()
		if (focusId) openPhotoFromLocation(focusId)
	} catch (exception) {
		if (exception instanceof DOMException && exception.name === 'AbortError') return
		error.value = true
	} finally {
		if (pageController === controller) {
			loading.value = false
		}
	}
}

function applyGalleryPage(payload: PublicGalleryPage) {
	items.value = payload.items
	total.value = payload.total
	settings.value = payload.gallery.settings
	title.value = payload.gallery.title
	currentPath.value = payload.path
	currentPage.value = payload.page
	pageCount.value = payload.pageCount
	groups.value = payload.groups
	indexState.value = payload.indexState
	scope.value = payload.scope
}

function onWindowScroll() {
	const delta = window.scrollY - lastScrollY
	lastScrollY = window.scrollY
	if (mobileViewport.value && activePanel.value === null && !bottomBarManual.value) {
		if (delta > 0) scrollIntent = Math.max(0, scrollIntent) + delta
		else if (delta < 0) scrollIntent = Math.min(0, scrollIntent) + delta
		if (window.scrollY <= 8 || scrollIntent <= -20) {
			bottomBarHidden.value = false
			scrollIntent = 0
		} else if (scrollIntent >= 40) {
			bottomBarHidden.value = true
			scrollIntent = 0
		}
	}
	window.clearTimeout(scrollTimer)
	scrollTimer = window.setTimeout(() => {
		const value = { scrollY: window.scrollY, fileId: activeIndex.value === null ? continuation.value?.fileId ?? null : mediaItems.value[activeIndex.value]?.id ?? null, path: currentPath.value, page: currentPage.value }
		continuation.value = value
		localStorage.setItem(continuationStorageKey(props.gallery.token), JSON.stringify(value))
	}, 80)
}

async function continueViewing() {
	const saved = continuation.value
	if (!saved) return
	continueVisible.value = false
	if (saved.path !== currentPath.value || saved.page !== currentPage.value) {
		currentPath.value = saved.path
		currentPage.value = saved.page
		updateLocation('replace', saved.fileId)
		await loadPage(saved.page, saved.fileId)
		await nextTick()
	}
	requestAnimationFrame(() => window.scrollTo({ top: saved.scrollY, behavior: 'smooth' }))
	if (saved.fileId) {
		const index = mediaItems.value.findIndex(item => item.id === saved.fileId)
		if (index >= 0) {
			await nextTick()
			activeIndex.value = index
		}
	}
}
async function shareGallery() {
	const { sharePublicGallery } = await import('./domain/publicGalleryActions.ts')
	await sharePublicGallery(title.value)
}

async function initializeCollaboration() {
	if (settings.value.mode !== 'collaboration') return
	try {
		const response = await fetch(publicEndpoint('session'), { credentials: 'same-origin' })
		if (response.ok && nonce.value) {
			const payload = await response.json() as { guest: GuestIdentity | null }
			if (payload.guest) guest.value = payload.guest
		}
	} catch {
		// A visitor may not have a guest identity yet.
	}
	await loadCollaboration()
	if (guest.value && nonce.value) guestDialogOpen.value = false
	if (guest.value && nonce.value && pendingMutation.value) {
		const pending = pendingMutation.value
		pendingMutation.value = null
		await performMutation(pending.path, pending.method, pending.body)
	}
	startCollaborationPolling()
}

function startCollaborationPolling() {
	window.clearInterval(collaborationTimer)
	if (!document.hidden) {
		collaborationTimer = window.setInterval(() => loadCollaboration(), 8000)
	}
}

function onVisibilityChange() {
	if (settings.value.mode !== 'collaboration') return
	if (!document.hidden) loadCollaboration()
	startCollaborationPolling()
}

async function joinCollaboration() {
	joining.value = true
	collaborationError.value = ''
	try {
		const response = await fetch(publicEndpoint('session'), {
			method: 'POST',
			credentials: 'same-origin',
			headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
			body: JSON.stringify({ displayName: guestName.value, email: guestEmail.value || null }),
		})
		const payload = await response.json() as { guest?: GuestIdentity, nonce?: string, message?: string }
		if (!response.ok || !payload.guest || !payload.nonce) {
			throw new Error(payload.message || t('proofing_gallery', 'Could not start review session'))
		}
		guest.value = payload.guest
		nonce.value = payload.nonce
		sessionStorage.setItem(`proofing-gallery-nonce:${props.gallery.token}`, payload.nonce)
		await loadCollaboration()
		guestDialogOpen.value = false
		if (pendingMutation.value) {
			const pending = pendingMutation.value
			pendingMutation.value = null
			await performMutation(pending.path, pending.method, pending.body)
		}
	} catch (exception) {
		collaborationError.value = exception instanceof Error ? exception.message : String(exception)
	} finally {
		joining.value = false
	}
}

async function loadCollaboration() {
	if (settings.value.mode !== 'collaboration') return
	try {
		const visibleIds = mediaItems.value.slice(0, 200).map(item => item.id)
		const unhydratedIds = visibleIds.filter(id => !collaborationHydratedIds.has(id))
		const hydration = unhydratedIds.length > 0
		const query = new URLSearchParams({
			cursor: String(hydration ? 0 : collaboration.value?.cursor ?? 0),
			fileIds: (hydration ? unhydratedIds : visibleIds).join(','),
		})
		const response = await fetch(publicEndpoint(`collaboration?${query}`), {
			headers: { Accept: 'application/json' },
		})
		if (!response.ok) throw response
		const payload = await response.json() as CollaborationState | { unchanged: true; cursor: number }
		if (!('unchanged' in payload)) {
			collaboration.value = collaboration.value === null ? payload : mergeCollaborationState(collaboration.value, payload, hydration ? unhydratedIds : [])
			for (const id of unhydratedIds) collaborationHydratedIds.add(id)
		}
		collaborationError.value = ''
	} catch {
		collaborationError.value = t('proofing_gallery', 'Review updates are temporarily unavailable.')
	}
}

async function mutateCollaboration(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) {
	if (!guest.value || !nonce.value) {
		pendingMutation.value = { path, method, body }
		guestDialogOpen.value = true
		return false
	}
	return performMutation(path, method, body)
}

async function performMutation(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) {
	const response = await fetch(publicEndpoint(`collaboration/${path}`), {
		method,
		credentials: 'same-origin',
		headers: {
			'Content-Type': 'application/json',
			Accept: 'application/json',
			'X-Proofing-Nonce': nonce.value,
		},
		body: body === undefined ? undefined : JSON.stringify(body),
	})
	if (!response.ok) {
		const payload = await response.json() as { message?: string }
		collaborationError.value = payload.message || t('proofing_gallery', 'The review change could not be saved.')
		return false
	}
	await loadCollaboration()
	return true
}

function applyView() {
	error.value = false
	currentPage.value = 1
	updateLocation('push')
	loadPage(1)
}

function queueSearch() {
	window.clearTimeout(searchTimer)
	searchTimer = window.setTimeout(() => {
		currentPage.value = 1
		updateLocation('replace')
		loadPage(1)
	}, 250)
}

async function navigateToPage(page: number) {
	const target = Math.max(1, Math.min(pageCount.value, page))
	if (target === currentPage.value) {
		setPanel(null)
		const grid = document.querySelector<HTMLElement>('.media-grid-shell')
		if (grid) window.scrollTo({ top: grid.getBoundingClientRect().top + window.scrollY - 16, behavior: 'smooth' })
		return
	}
	activePanel.value = null
	currentPage.value = target
	updateLocation('push')
	await loadPage(target)
	await nextTick()
	const grid = document.querySelector<HTMLElement>('.media-grid-shell')
	if (grid) window.scrollTo({ top: grid.getBoundingClientRect().top + window.scrollY - 16, behavior: 'smooth' })
}

async function saveSelection() {
	if (!selectionName.value.trim() || selectedIds.value.length === 0) return
	savingSelection.value = true
	if (await mutateCollaboration('selections', 'POST', {
		name: selectionName.value,
		message: selectionMessage.value,
		fileIds: selectedIds.value,
	})) {
		selectionName.value = ''
		selectionMessage.value = ''
		selectedIds.value = []
	}
	savingSelection.value = false
}

function previewUrl(item: MediaItem, width = 900, height = 900, mode: 'cover' | 'fit' = 'cover'): string {
	return publicEndpoint(`media/${item.id}/preview?x=${width}&y=${height}&mode=${mode}`)
}

function tilePreviewUrl(item: MediaItem): string {
	return previewUrl(item, 900, 900, 'fit')
}

function itemRatio(item: MediaItem): number {
	const dimensions = mediaDimensions.value[item.id]
	const width = dimensions?.width ?? item.width ?? item.metadata?.width ?? 0
	const height = dimensions?.height ?? item.height ?? item.metadata?.height ?? 0
	if (width > 0 && height > 0) return width / height
	return item.mimeType.startsWith('video/') ? 16 / 9 : 4 / 3
}

function rememberDimensions(item: MediaItem, event: Event) {
	const image = event.currentTarget as HTMLImageElement
	if (!image.naturalWidth || !image.naturalHeight) return
	mediaDimensions.value = {
		...mediaDimensions.value,
		[item.id]: { width: image.naturalWidth, height: image.naturalHeight },
	}
}

function assetUrl(kind: 'logo' | 'hero'): string {
	return publicEndpoint(`asset/${kind}`)
}

function streamUrl(item: MediaItem): string {
	return publicEndpoint(`media/${item.id}/stream`)
}

function downloadUrl(item: MediaItem): string {
	return publicEndpoint(`media/${item.id}/download`)
}

function selectionUrl(kind: 'download/selection' | 'contact-sheet'): string {
	return publicEndpoint(`${kind}?fileIds=${selectedIds.value.join(',')}`)
}

async function startDownload(url: string, newTab = false) {
	const { triggerPublicDownload } = await import('./domain/publicGalleryActions.ts')
	triggerPublicDownload(url, newTab)
	activePanel.value = null
}

function selectionExportUrl(selectionId: string, format: 'csv' | 'plain' | 'search', fields: string[] = []): string {
	const url = new URL(publicEndpoint(`collaboration/selections/${selectionId}/export`), window.location.origin)
	url.searchParams.set('format', format)
	if (fields.length) url.searchParams.set('fields', fields.join(','))
	return url.toString()
}

function toggleSelection(item: MediaItem) {
	selectedIds.value = selectedIds.value.includes(item.id)
		? selectedIds.value.filter(id => id !== item.id)
		: [...selectedIds.value, item.id]
}

function toggleCompare(item: MediaItem) {
	compareIds.value = compareIds.value.includes(item.id)
		? compareIds.value.filter(id => id !== item.id)
		: compareIds.value.length < 4 ? [...compareIds.value, item.id] : compareIds.value
	localStorage.setItem(`proofing-gallery-compare:${props.gallery.token}`, JSON.stringify(compareIds.value))
}

function clearCompare() {
	compareIds.value = []
	localStorage.removeItem(`proofing-gallery-compare:${props.gallery.token}`)
}

function publicEndpoint(path: string): string {
	return generateUrl(`/apps/proofing_gallery/public/${props.gallery.token}/${path}`)
}

function openItem(item: MediaItem, event?: MouseEvent) {
	activePanel.value = null
	if (!item.folder) {
		activeOpener.value = event?.currentTarget instanceof HTMLElement ? event.currentTarget : null
		activeIndex.value = mediaItems.value.findIndex(media => media.id === item.id)
		continuation.value = { scrollY: window.scrollY, fileId: item.id, path: currentPath.value, page: currentPage.value }
		localStorage.setItem(continuationStorageKey(props.gallery.token), JSON.stringify(continuation.value))
		updateLocation('push', item.id, { proofingGalleryPhoto: true })
		return
	}
	currentPath.value = [currentPath.value, item.name].filter(Boolean).join('/')
	currentPage.value = 1
	error.value = false
	updateLocation('push')
	loadPage(1)
}

function openPhotoFromLocation(fileId: number) {
	const index = mediaItems.value.findIndex(item => item.id === fileId)
	if (index < 0) return
	activeIndex.value = index
}

function onLightboxActive(item: MediaItem) {
	if (!applyingHistory) updateLocation('replace', item.id, { proofingGalleryPhoto: true })
}

function closeLightbox() {
	if (!applyingHistory && new URL(window.location.href).searchParams.has('photo')) {
		window.history.back()
		return
	}
	activeIndex.value = null
	activeOpener.value = null
}

function mediaAccessibleName(item: MediaItem): string {
	const action = item.folder
		? t('proofing_gallery', 'Open folder {name}', { name: item.name })
		: t('proofing_gallery', 'Open {name}', { name: item.name })
	const likeCount = collaboration.value?.likes[item.id]?.count ?? 0
	return likeCount > 0
		? `${action}. ${n('proofing_gallery', '%n like', '%n likes', likeCount)}`
		: action
}

function startsGroup(item: MediaItem, index: number): boolean {
	return groupBy.value !== 'none' && (index === 0 || items.value[index - 1]?.group !== item.group)
}

function groupLabel(group: string | undefined): string {
	if (group === 'image') return t('proofing_gallery', 'Images')
	if (group === 'video') return t('proofing_gallery', 'Videos')
	if (group === 'root') return t('proofing_gallery', 'Main folder')
	return group || t('proofing_gallery', 'Other')
}

function upOneLevel() {
	currentPath.value = currentPath.value.split('/').slice(0, -1).join('/')
	currentPage.value = 1
	error.value = false
	updateLocation('push')
	loadPage(1)
}
</script>

<template>
	<main
		class="public-gallery"
		:class="[
			`public-gallery--theme-${settings.presentation?.theme ?? settings.appearance.theme ?? 'dark'}`,
			`public-gallery--motion-${settings.presentation?.motionPreset ?? 'expressive'}`,
			`public-gallery--layout-${layout}`,
			`public-gallery--tiles-${settings.presentation?.tileSize ?? settings.appearance.tileSize ?? 'medium'}`,
			`public-gallery--gap-${settings.presentation?.tileGap ?? settings.appearance.tileGap ?? 'normal'}`,
			`public-gallery--radius-${settings.presentation?.tileRadius ?? settings.appearance.tileRadius ?? 'soft'}`,
		]"
		:style="pageStyle">
		<PublicGalleryHeader
			:title="title"
			:total="total"
			:settings="settings"
			:logo-url="headerLogoUrl"
			:hero-url="headerHeroUrl" />
		<div v-if="continueVisible" class="continuation-banner" role="status">
			<span>{{ t('proofing_gallery', 'Continue where you left off?') }}</span>
			<button type="button" @click="continueViewing">
				{{ t('proofing_gallery', 'Continue viewing') }}
			</button>
			<button type="button" :aria-label="t('proofing_gallery', 'Dismiss')" @click="continueVisible = false">
				×
			</button>
		</div>

		<section class="public-gallery__content" :aria-busy="loading">
			<PublicGuestIdentity v-if="settings.mode === 'collaboration' && guest"
				:guest="guest"
				:token="gallery.token"
				:nonce="nonce"
				:private-feedback="collaboration?.policy.visibility === 'private'"
				:allow-uploads="settings.allowGuestUploads"
				@deleted="guest = null; nonce = ''; collaboration = null"
				@error="collaborationError = $event" />
			<p v-if="collaborationError" class="collaboration-error" role="status">
				{{ collaborationError }}
			</p>
			<PublicGalleryControls
				key="gallery-chrome"
				v-model:search="search"
				v-model:sort-by="sortBy"
				v-model:sort-direction="sortDirection"
				v-model:group-by="groupBy"
				v-model:layout="layout"
				v-bind="galleryControlProps()"
				hide-pager
				@apply="applyView"
				@search="queueSearch"
				@share="shareGallery"
				@navigate="navigateToPage"
				@update:panel="setPanel"
				@toggle-bar="toggleBottomBar"
				@select-downloads="setPanel(null)"
				@download-selection="startDownload(selectionUrl('download/selection'))"
				@contact-sheet="startDownload(selectionUrl('contact-sheet'), true)" />
			<div v-if="activeFilterCount" class="gallery-filter-chips" :aria-label="t('proofing_gallery', 'Gallery tools')">
				<button v-if="groupBy !== 'none'" type="button" @click="groupBy = 'none'; applyView()">
					{{ groupBy === 'folder' ? t('proofing_gallery', 'Folder') : t('proofing_gallery', 'File type') }} ×
				</button>
				<button v-if="layout !== 'grid'" type="button" @click="layout = 'grid'">
					{{ layout === 'masonry' ? t('proofing_gallery', 'Masonry') : layout === 'story' ? t('proofing_gallery', 'Story') : t('proofing_gallery', 'List') }} ×
				</button>
			</div>
			<div v-if="!mobileViewport || currentPath" class="public-gallery__summary">
				<p>
					<button v-if="currentPath" type="button" @click="upOneLevel">
						←
					</button>
					<span v-if="currentPath">{{ currentPath }}</span>
					<span v-else>{{ n('proofing_gallery', '%n file', '%n files', total) }}</span>
				</p>
				<p v-if="settings.mode === 'collaboration'">
					{{ t('proofing_gallery', 'Select an image to review it.') }}
				</p>
			</div>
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
			<Transition name="proof-rail">
				<div v-if="(canDownloadSelection || (settings.mode === 'collaboration' && settings.review?.selections !== false)) && selectedIds.length" class="delivery-bar proof-rail">
					<TransitionGroup name="proof-preview"
						tag="div"
						class="proof-rail__previews"
						aria-hidden="true">
						<img v-for="item in selectedItems.slice(0, 6)"
							:key="item.id"
							:src="previewUrl(item, 96, 72)"
							alt="">
					</TransitionGroup>
					<span>{{ n('proofing_gallery', '%n item selected', '%n items selected', selectedIds.length) }}</span>
					<a v-if="canDownloadSelection" :href="selectionUrl('download/selection')">{{ t('proofing_gallery', 'Download ZIP') }}</a>
					<a v-if="canDownloadSelection && settings.delivery?.contactSheet !== false" :href="selectionUrl('contact-sheet')" target="_blank">{{ t('proofing_gallery', 'Print contact sheet') }}</a>
					<template v-if="settings.mode === 'collaboration' && settings.review?.selections !== false">
						<input
							id="proofing-gallery-selection-name"
							v-model="selectionName"
							name="selectionName"
							maxlength="120"
							:placeholder="t('proofing_gallery', 'Selection name')"
							:aria-label="t('proofing_gallery', 'Selection name')">
						<input
							id="proofing-gallery-selection-message"
							v-model="selectionMessage"
							name="selectionMessage"
							maxlength="2000"
							:placeholder="t('proofing_gallery', 'Message (optional)')"
							:aria-label="t('proofing_gallery', 'Message (optional)')">
						<button type="button" :disabled="savingSelection || !selectionName.trim()" @click="saveSelection">
							{{ t('proofing_gallery', 'Save selection') }}
						</button>
					</template>
					<button type="button" @click="selectedIds = []">
						{{ t('proofing_gallery', 'Clear') }}
					</button>
				</div>
			</Transition>
			<Transition name="proof-rail">
				<div v-if="compareItems.length" class="compare-rail">
					<div>
						<img v-for="item in compareItems"
							:key="item.id"
							:src="previewUrl(item, 80, 64, 'fit')"
							alt="">
					</div>
					<span>{{ n('proofing_gallery', '%n photo to compare', '%n photos to compare', compareItems.length) }}</span>
					<button type="button" :disabled="compareItems.length < 2" @click="compareOpen = true">
						{{ t('proofing_gallery', 'Open light table') }}
					</button>
					<button type="button" @click="clearCompare">
						{{ t('proofing_gallery', 'Clear') }}
					</button>
				</div>
			</Transition>

			<div v-if="loading" class="public-gallery__skeleton" aria-label="Loading gallery">
				<span v-for="index in 12" :key="index" />
			</div>

			<div v-else-if="error" class="public-gallery__message" role="alert">
				<h2>{{ t('proofing_gallery', 'The gallery could not be loaded') }}</h2>
				<button type="button" @click="loadPage(currentPage)">
					{{ t('proofing_gallery', 'Try again') }}
				</button>
			</div>

			<div v-else-if="items.length === 0" class="public-gallery__message">
				<h2>{{ t('proofing_gallery', 'This gallery is empty') }}</h2>
				<p>{{ t('proofing_gallery', 'New photographs will appear here automatically.') }}</p>
			</div>

			<PublicStoryGallery
				v-else-if="layout === 'story'"
				:sections="settings.presentation.story.sections"
				:show-all-media="settings.presentation.story.showAllMedia"
				:items="mediaItems"
				:preview-url="previewUrl"
				@open="openItem"
				@compare="toggleCompare" />

			<div v-else class="media-grid-shell" :style="gridPlaceholderStyle">
				<VirtualMediaGrid
					class="media-grid"
					:class="[
						`media-grid--${layout}`,
					]"
					:items="items"
					:mode="layout"
					:min-item-width="tileMinWidth"
					:target-row-height="targetRowHeight"
					photographic
					:gap="tileGap"
					:item-dimensions="mediaDimensions"
					:aria-label="t('proofing_gallery', 'Gallery files')">
					<template #default="{ item, index }">
						<article
							class="media-tile"
							:class="{ 'media-tile--selected': selectedIds.includes(item.id), 'media-tile--lead': item.id === mediaItems[0]?.id }">
							<span v-if="startsGroup(item, index)" class="media-tile__group">{{ groupLabel(item.group) }}</span>
							<button
								class="media-tile__open"
								type="button"
								:aria-label="mediaAccessibleName(item)"
								@click="openItem(item, $event)">
								<ProgressiveImage
									v-if="item.mimeType.startsWith('image/')"
									:src="tilePreviewUrl(item)"
									class="media-tile__image"
									direct
									:priority="item.id === mediaItems[0]?.id"
									@load="rememberDimensions(item, $event)" />
								<span v-else-if="item.folder" class="media-tile__folder" aria-hidden="true" />
								<span v-else class="media-tile__video" aria-hidden="true">▶</span>
								<span v-if="layout === 'list'" class="media-tile__details" aria-hidden="true">
									<strong v-if="settings.presentation?.showFilenames ?? settings.showFilenames">{{ item.name }}</strong>
									<span><PublicMediaListDetails :item="item" :dimensions="mediaDimensions" /></span>
								</span>
								<span v-else-if="settings.presentation?.showFilenames ?? settings.showFilenames" class="media-tile__name" aria-hidden="true">
									{{ item.name }}
								</span>
								<span
									v-if="settings.mode === 'collaboration' && !item.folder && collaboration?.likes[item.id]?.count"
									class="media-tile__likes"
									aria-hidden="true">
									♥ {{ collaboration.likes[item.id].count }}
								</span>
							</button>
							<button v-if="!item.folder"
								class="media-tile__compare"
								type="button"
								:aria-pressed="compareIds.includes(item.id)"
								:aria-label="t('proofing_gallery', 'Add {name} to compare', { name: item.name })"
								@click="toggleCompare(item)">
								{{ compareIds.includes(item.id) ? 'A/B ✓' : 'A/B' }}
							</button>
							<button
								v-if="(canDownloadSelection || (settings.mode === 'collaboration' && settings.review?.selections !== false)) && !item.folder"
								class="media-tile__select"
								:class="{ 'media-tile__select--active': selectedIds.includes(item.id) }"
								type="button"
								:aria-checked="selectedIds.includes(item.id)"
								role="checkbox"
								:aria-label="t('proofing_gallery', 'Select {name}', { name: item.name })"
								@click="toggleSelection(item)">
								{{ selectedIds.includes(item.id) ? '✓' : '+' }}
							</button>
						</article>
					</template>
				</VirtualMediaGrid>
			</div>

			<PublicGalleryControls
				key="gallery-pager"
				v-model:search="search"
				v-model:sort-by="sortBy"
				v-model:sort-direction="sortDirection"
				v-model:group-by="groupBy"
				v-model:layout="layout"
				v-bind="galleryControlProps()"
				hide-chrome
				@navigate="navigateToPage"
				@update:panel="setPanel" />
		</section>

		<PublicReviewBar v-if="review.enabled"
			:review="review"
			:guest="Boolean(guest)"
			:nonce="nonce"
			:token="gallery.token"
			:dialog-open="guestDialogOpen"
			@identify="guestDialogOpen = true"
			@updated="review = $event"
			@error="collaborationError = $event" />

		<div class="public-gallery__footer">
			<span>{{ title }}</span>
			<span>{{ t('proofing_gallery', 'Shared securely with Nextcloud') }}</span>
		</div>

		<div v-if="guestDialogOpen"
			class="guest-dialog"
			role="presentation"
			@click.self="guestDialogOpen = false; pendingMutation = null">
			<form role="dialog"
				aria-modal="true"
				:aria-label="t('proofing_gallery', 'Identify for feedback')"
				@submit.prevent="joinCollaboration">
				<header>
					<h2>{{ t('proofing_gallery', 'Who is giving feedback?') }}</h2>
					<button type="button" :aria-label="t('proofing_gallery', 'Close')" @click="guestDialogOpen = false; pendingMutation = null">
						×
					</button>
				</header>
				<p>{{ t('proofing_gallery', 'Your name keeps comments and selections clear for everyone.') }}</p>
				<label>
					<span>{{ t('proofing_gallery', 'Your name') }}</span>
					<input id="proofing-gallery-guest-name"
						v-model="guestName"
						name="displayName"
						autocomplete="name"
						required
						maxlength="120"
						autofocus>
				</label>
				<label>
					<span>{{ t('proofing_gallery', 'Email (optional)') }}</span>
					<input id="proofing-gallery-guest-email"
						v-model="guestEmail"
						name="email"
						autocomplete="email"
						type="email">
				</label>
				<button class="guest-dialog__submit" type="submit" :disabled="joining">
					{{ joining ? t('proofing_gallery', 'Saving…') : t('proofing_gallery', 'Continue') }}
				</button>
			</form>
		</div>

		<PublicLightbox
			v-if="activeIndex !== null"
			:media-items="mediaItems"
			:initial-index="activeIndex"
			:initial-element="activeOpener"
			:settings="settings"
			:collaboration="collaboration"
			:dimensions="mediaDimensions"
			:mutate="mutateCollaboration"
			:preview-url="previewUrl"
			:stream-url="streamUrl"
			:download-url="downloadUrl"
			:selection-export-url="selectionExportUrl"
			:compare-ids="compareIds"
			@toggle-compare="toggleCompare"
			@active-change="onLightboxActive"
			@close="closeLightbox" />
		<PublicCompareLightTable v-if="compareOpen"
			:items="compareItems"
			:preview-url="previewUrl"
			@remove="itemId => { const item = mediaItems.find(value => value.id === itemId); if (item) toggleCompare(item); if (compareItems.length < 2) compareOpen = false }"
			@close="compareOpen = false" />
	</main>
</template>

<style scoped src="./styles/PublicApp.css"></style>
