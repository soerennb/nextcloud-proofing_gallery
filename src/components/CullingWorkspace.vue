<script setup lang="ts">
import { confirmGuestSignalApply, confirmXmpApply, promptViewName } from '../services/cullingDialogs.ts'
import GalleryHelpTopic from './GalleryHelpTopic.vue'
import { cancelledRequest, fetchCullingPage } from '../services/cullingPage.ts'
import { mediaSortOptions } from '../domain/mediaSorting.ts'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import CullingHeader from './CullingHeader.vue'
import ArrowRightIcon from 'vue-material-design-icons/ArrowRight.vue'
import OwnerSortControl from './OwnerSortControl.vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import StarIcon from 'vue-material-design-icons/Star.vue'

import { cullingShortcut, hasCommandModifier } from '../domain/cullingShortcuts.ts'
import { CULLING_COLORS, defaultCullState, effectiveCullingFilmstripPlacement } from '../domain/cullingWorkspace.ts'
import { useOwnerMediaFeedback } from '../composables/useOwnerMediaFeedback.ts'
import { fetchGuestRatings, fetchIndexedMedia, fetchMediaCulling, fetchSemanticStatus, fetchUserPreferences, ownerPreviewUrl, previewGuestRatingPromotion, promoteGuestRatings, rebuildGalleryMediaIndex, rebuildSemanticIndex, searchSemanticMedia, synchronizeCullingXmp, updateMediaCulling, updateUserPreferences } from '../services/galleryApi.ts'
import type { CullColor, CullingXmpReport, CullPick, Gallery, GuestRatingAggregate, GuestRatingPromotion, IndexedMediaItem, MediaCull, UserPreferences } from '../types.ts'
import CullingFilmstrip from './CullingFilmstrip.vue'
import CullingLoupe from './CullingLoupe.vue'

const props = defineProps<{ gallery: Gallery }>()
const emit = defineEmits<{ exit: [] }>()

const items = ref<IndexedMediaItem[]>([])
const states = ref<Record<number, MediaCull>>({})
const total = ref(0)
const cursor = ref<string | null>(null)
const loading = ref(true)
const loadingMore = ref(false)
const indexing = ref(false)
const saving = ref(false)
const failure = ref(false)
const selectedIds = ref<number[]>([])
const activeId = ref<number | null>(null)
const ratingFilter = ref(-1)
const pickFilter = ref<'all' | CullPick>('all')
const colorFilter = ref<'all' | CullColor>('all')
// Client feedback is filtered on the server, so it spans every page of the gallery, not only the loaded photos.
const clientFilter = ref<'all' | 'chosen' | 'commented'>('all')
const sortBy = ref<'name' | 'modified' | 'size' | 'capturedAt'>(props.gallery.settings.navigation.sortBy === 'collection' ? 'name' : props.gallery.settings.navigation.sortBy)
const sortDirection = ref(props.gallery.settings.navigation.sortDirection)
const savedViews = ref<UserPreferences['savedViews']>([])
const { feedback: clientFeedback, loadFeedback } = useOwnerMediaFeedback(() => props.gallery.id)
const activeViewId = ref('')
const viewWorking = ref(false)
const showShortcuts = ref(false)
const xmpOpen = ref(false)
const xmpWorking = ref(false)
const xmpReport = ref<CullingXmpReport | null>(null)
const xmpChoices = ref<Record<'rating' | 'color' | 'pick', 'app' | 'xmp'>>({ rating: 'app', color: 'app', pick: 'app' })
const guestOpen = ref(false)
const guestWorking = ref(false)
const guestRatings = ref<GuestRatingAggregate[]>([])
const guestRatingsTotal = ref(0)
const guestRatingsCursor = ref<string | null>(null)
const guestPlan = ref<GuestRatingPromotion[]>([])
const undoStack = ref<Array<Record<number, MediaCull>>>([])
const semanticQuery = ref('')
const semanticMatches = ref<number[] | null>(null)
const semanticWorking = ref(false)
const semanticEnabled = ref(false)
const semanticProvider = ref<'disabled' | 'local' | 'https'>('disabled')
const filmstripPlacement = ref<UserPreferences['cullingFilmstripPlacement']>('auto')
const filmstripSize = ref(112)
const focusMode = ref(false)
const cullingStage = ref<HTMLElement | null>(null)
const focusButton = ref<InstanceType<typeof NcButton> | null>(null)
const chromeVisible = ref(true)
const secondaryToolsOpen = ref(false)
const browserFullscreen = ref(false)
const viewportWidth = ref(typeof window === 'undefined' ? 1280 : window.innerWidth)
let disposed = false
let controller: AbortController | undefined

function isReviewed(state: MediaCull) { return state.rating > 0 || state.pick !== 'none' || state.color !== 'none' }

const stateFor = (fileId: number) => states.value[fileId] ?? defaultCullState(fileId)
const filters = computed(() => ({ ownerRating: ratingFilter.value < 0 ? undefined : ratingFilter.value, ownerPick: pickFilter.value === 'all' ? undefined : pickFilter.value, ownerColor: colorFilter.value === 'all' ? undefined : colorFilter.value, fileIds: semanticMatches.value ?? undefined, clientFeedback: clientFilter.value === 'all' ? undefined : clientFilter.value }))
const filteredItems = computed(() => items.value)
const activeIndex = computed(() => filteredItems.value.findIndex(item => item.id === activeId.value))
const activeItem = computed(() => activeIndex.value < 0 ? null : filteredItems.value[activeIndex.value])
const effectiveFilmstripPlacement = computed(() => effectiveCullingFilmstripPlacement(filmstripPlacement.value, viewportWidth.value))
const targetIds = computed(() => selectedIds.value.length ? selectedIds.value : activeId.value === null ? [] : [activeId.value])
const reviewedCount = computed(() => items.value.filter(item => isReviewed(stateFor(item.id))).length)
const progress = computed(() => ({ reviewed: reviewedCount.value, percent: items.value.length ? Math.round(reviewedCount.value / items.value.length * 100) : 0 }))

watch(filters, () => { void loadPage(true) })

// Keep the focus on a visible photo: the first one when the current one was filtered out, none when nothing is left.
watch(filteredItems, visibleItems => {
	if (!visibleItems.some(item => item.id === activeId.value)) activeId.value = visibleItems[0]?.id ?? null
})

function finishLoading() { loading.value = false; loadingMore.value = false; indexing.value = false }

function hasFilters() { return Object.values(filters.value).some(value => value !== undefined) }

function needsIndex(reset: boolean, count: number) { return reset && count === 0 && !hasFilters() }

function cullingStates(reset: boolean) { return reset ? {} : states.value }

async function loadPage(reset = false) {
	if (disposed) return
	if (!reset && loadingMore.value) return
	if (reset) {
		controller?.abort()
		cursor.value = null
		loading.value = true
	} else loadingMore.value = true
	const request = new AbortController()
	controller = request
	const current = () => !disposed && controller === request && !request.signal.aborted
	try {
		const loaded = await fetchCullingPage(props.gallery.id, cursor.value, request.signal, sortBy.value, sortDirection.value, filters.value)
		reset ||= loaded.reset
		let page = loaded.page
		if (needsIndex(reset, page.total)) {
			indexing.value = true
			await rebuildGalleryMediaIndex(props.gallery.id)
			page = await fetchIndexedMedia(props.gallery.id, 200, null, '', request.signal, sortBy.value, sortDirection.value, filters.value)
		}
		const culls = await fetchMediaCulling(props.gallery.id, page.items.map(item => item.id))
		if (!current()) return
		items.value = reset ? page.items : [...items.value, ...page.items]
		void loadFeedback(page.items.map(item => item.id), reset)
		states.value = { ...cullingStates(reset), ...Object.fromEntries(culls.map(state => [state.fileId, state])) }
		selectedIds.value = selectedIds.value.filter(id => items.value.some(item => item.id === id))
		total.value = page.total
		cursor.value = page.nextCursor
		failure.value = false
	} catch (error) {
		if (current() && !cancelledRequest(error)) {
			failure.value = true
			showError(t('proofing_gallery', 'The culling workspace could not be loaded.'))
		}
	} finally {
		if (current()) finishLoading()
	}
}

async function loadSavedViews() {
	try {
		const preferences = (await fetchUserPreferences()).preferences
		savedViews.value = preferences.savedViews.filter(view => view.galleryId === props.gallery.id)
		filmstripPlacement.value = preferences.cullingFilmstripPlacement
		filmstripSize.value = preferences.cullingFilmstripSize
	} catch { /* Culling remains fully usable without presets. */ }
}

async function saveFilmstripPlacement() {
	try {
		const preferences = await updateUserPreferences({ cullingFilmstripPlacement: filmstripPlacement.value, cullingFilmstripSize: filmstripSize.value })
		filmstripPlacement.value = preferences.cullingFilmstripPlacement
		filmstripSize.value = preferences.cullingFilmstripSize
	} catch {
		showError(t('proofing_gallery', 'The filmstrip layout could not be saved.'))
	}
}

async function loadSemanticStatus() {
	try {
		const status = await fetchSemanticStatus(props.gallery.id)
		semanticEnabled.value = status.enabled
		semanticProvider.value = status.provider
	} catch {
		[semanticEnabled.value, semanticProvider.value] = [false, 'disabled']
	}
}

async function runSemanticSearch() {
	if (semanticQuery.value.trim().length < 2 || semanticWorking.value) return
	semanticWorking.value = true
	try {
		semanticMatches.value = (await searchSemanticMedia(props.gallery.id, semanticQuery.value)).map(item => item.fileId)
		showSuccess(t('proofing_gallery', '{count} search matches found.', { count: semanticMatches.value.length }))
	} catch {
		showError(t('proofing_gallery', 'Media search is unavailable. Ask an administrator to enable and index it.'))
	} finally { semanticWorking.value = false }
}

async function queueSemanticIndex() {
	if (semanticWorking.value) return
	semanticWorking.value = true
	try {
		await rebuildSemanticIndex(props.gallery.id)
		showSuccess(t('proofing_gallery', 'Media search indexing was queued.'))
	} catch { showError(t('proofing_gallery', 'Media search indexing could not be queued.')) } finally { semanticWorking.value = false }
}

async function applySavedView() {
	const view = savedViews.value.find(item => item.id === activeViewId.value)
	if (!view) return
	ratingFilter.value = view.filters.rating
	pickFilter.value = view.filters.pick
	colorFilter.value = view.filters.color
	sortBy.value = view.filters.sortBy
	sortDirection.value = view.filters.sortDirection
	await loadPage(true)
}

async function saveCurrentView() {
	const name = await promptViewName()
	if (!name || viewWorking.value) return
	viewWorking.value = true
	try {
		const preferences = (await fetchUserPreferences()).preferences
		const view = {
			id: `view_${Date.now().toString(36)}`,
			name: name.slice(0, 80),
			galleryId: props.gallery.id,
			filters: { sortBy: sortBy.value, sortDirection: sortDirection.value, rating: ratingFilter.value, pick: pickFilter.value, color: colorFilter.value },
			updatedAt: Math.floor(Date.now() / 1000),
		}
		const updated = await updateUserPreferences({ savedViews: [...preferences.savedViews.filter(item => item.galleryId !== props.gallery.id || item.name !== view.name), view].slice(-20) })
		savedViews.value = updated.savedViews.filter(item => item.galleryId === props.gallery.id)
		activeViewId.value = view.id
		showSuccess(t('proofing_gallery', 'View saved across your devices.'))
	} catch { showError(t('proofing_gallery', 'The saved view could not be stored.')) } finally { viewWorking.value = false }
}

async function deleteSavedView() {
	if (!activeViewId.value || viewWorking.value) return
	viewWorking.value = true
	try {
		const preferences = (await fetchUserPreferences()).preferences
		const updated = await updateUserPreferences({ savedViews: preferences.savedViews.filter(item => item.id !== activeViewId.value) })
		savedViews.value = updated.savedViews.filter(item => item.galleryId === props.gallery.id)
		activeViewId.value = ''
	} catch { showError(t('proofing_gallery', 'The saved view could not be removed.')) } finally { viewWorking.value = false }
}

function select(item: { id: number }, range = false) {
	if (range && activeId.value !== null) {
		const from = filteredItems.value.findIndex(entry => entry.id === activeId.value)
		const to = filteredItems.value.findIndex(entry => entry.id === item.id)
		const ids = filteredItems.value.slice(Math.min(from, to), Math.max(from, to) + 1).map(entry => entry.id)
		selectedIds.value = [...new Set([...selectedIds.value, ...ids])].slice(0, 200)
	} else activeId.value = item.id
}

function toggleSelected(fileId: number) {
	selectedIds.value = selectedIds.value.includes(fileId)
		? selectedIds.value.filter(id => id !== fileId)
		: [...selectedIds.value, fileId].slice(0, 200)
}

async function mutate(changes: Partial<Pick<MediaCull, 'rating' | 'color' | 'pick'>>) {
	const ids = targetIds.value.slice(0, 200)
	if (!ids.length || saving.value) return
	const before = Object.fromEntries(ids.map(id => [id, structuredClone(stateFor(id))]))
	undoStack.value = [...undoStack.value.slice(-19), before]
	for (const id of ids) states.value[id] = { ...stateFor(id), ...changes }
	saving.value = true
	try {
		const updated = await updateMediaCulling(props.gallery.id, ids.map(id => {
			const state = states.value[id]
			return { ...state, expectedRevision: before[id].revision }
		}))
		states.value = { ...states.value, ...Object.fromEntries(updated.map(state => [state.fileId, state])) }
		failure.value = false
		if (hasFilters()) await loadPage(true)
	} catch {
		states.value = { ...states.value, ...before }
		undoStack.value = undoStack.value.slice(0, -1)
		failure.value = true
		showError(t('proofing_gallery', 'The rating changed elsewhere or could not be saved. The latest saved values were restored.'))
		await reloadStates(ids)
	} finally {
		saving.value = false
	}
}

async function reloadStates(ids: number[]) {
	try {
		const fresh = await fetchMediaCulling(props.gallery.id, ids)
		const replacements = Object.fromEntries(ids.map(id => [id, defaultCullState(id)]))
		states.value = { ...states.value, ...replacements, ...Object.fromEntries(fresh.map(state => [state.fileId, state])) }
	} catch { /* The optimistic rollback remains visible and retryable. */ }
}

async function undo() {
	const before = undoStack.value.at(-1)
	if (!before || saving.value) return
	undoStack.value = undoStack.value.slice(0, -1)
	const current = Object.fromEntries(Object.keys(before).map(key => [Number(key), stateFor(Number(key))]))
	states.value = { ...states.value, ...before }
	saving.value = true
	try {
		const updated = await updateMediaCulling(props.gallery.id, Object.values(before).map(state => ({
			...state,
			expectedRevision: current[state.fileId].revision,
		})))
		states.value = { ...states.value, ...Object.fromEntries(updated.map(state => [state.fileId, state])) }
		if (hasFilters()) await loadPage(true)
		showSuccess(t('proofing_gallery', 'Last culling change undone.'))
	} catch {
		states.value = { ...states.value, ...current }
		showError(t('proofing_gallery', 'The change could not be undone because the files changed elsewhere.'))
	} finally { saving.value = false }
}

async function openXmp() {
	xmpOpen.value = !xmpOpen.value
	if (xmpOpen.value && xmpReport.value === null) await runXmp('report', true)
}

async function runXmp(mode: 'report' | 'app' | 'xmp' | 'merge', dryRun: boolean) {
	if (xmpWorking.value) return
	if (!dryRun && !await confirmXmpApply()) return
	xmpWorking.value = true
	try {
		const combined: CullingXmpReport = { items: [], total: 0, offset: 0, limit: dryRun ? 500 : 200, nextOffset: 0, dryRun }
		while (combined.nextOffset !== null) {
			const page = await synchronizeCullingXmp(props.gallery.id, {
				mode,
				dryRun,
				limit: combined.limit,
				offset: combined.nextOffset,
				fieldChoices: xmpChoices.value,
			})
			combined.items.push(...page.items)
			combined.total = page.total
			combined.nextOffset = page.nextOffset
		}
		xmpReport.value = combined
		if (!dryRun) {
			showSuccess(t('proofing_gallery', 'XMP synchronization completed.'))
			await loadPage(true)
		}
	} catch {
		showError(t('proofing_gallery', 'XMP synchronization could not be completed.'))
	} finally {
		xmpWorking.value = false
	}
}

async function openGuestSignals(force = false) {
	guestOpen.value = force ? true : !guestOpen.value
	if (!guestOpen.value || (guestRatings.value.length && !force)) return
	guestWorking.value = true
	try {
		const page = await fetchGuestRatings(props.gallery.id)
		guestRatings.value = page.items
		guestRatingsTotal.value = page.total
		guestRatingsCursor.value = page.nextCursor
		guestPlan.value = []
		await nextTick()
		document.getElementById('guest-signal-title')?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
	} catch { showError(t('proofing_gallery', 'Client ratings could not be loaded.')) } finally { guestWorking.value = false }
}

async function loadMoreGuestSignals() {
	if (!guestRatingsCursor.value || guestWorking.value) return
	guestWorking.value = true
	try {
		const page = await fetchGuestRatings(props.gallery.id, guestRatingsCursor.value)
		guestRatings.value.push(...page.items)
		guestRatingsTotal.value = page.total
		guestRatingsCursor.value = page.nextCursor
	} catch { showError(t('proofing_gallery', 'Client ratings could not be loaded.')) } finally { guestWorking.value = false }
}

async function buildGuestPlan() {
	const ids = selectedIds.value.length ? selectedIds.value : guestRatings.value.map(item => item.fileId)
	if (!ids.length || guestWorking.value) return
	guestWorking.value = true
	try {
		guestPlan.value = await previewGuestRatingPromotion(props.gallery.id, ids.slice(0, 200))
	} catch {
		showError(t('proofing_gallery', 'The promotion preview could not be created.'))
	} finally { guestWorking.value = false }
}

async function applyGuestPlan() {
	if (!guestPlan.value.length || guestWorking.value) return
	if (!await confirmGuestSignalApply()) return
	guestWorking.value = true
	try {
		const updated = await promoteGuestRatings(props.gallery.id, guestPlan.value)
		states.value = { ...states.value, ...Object.fromEntries(updated.map(state => [state.fileId, state])) }
		guestPlan.value = []
		showSuccess(t('proofing_gallery', 'Client signal applied to owner culling. XMP remains unchanged.'))
	} catch {
		showError(t('proofing_gallery', 'Client feedback or owner culling changed. Create a fresh preview.'))
	} finally { guestWorking.value = false }
}

function moveActive(delta: number) {
	if (!filteredItems.value.length) return
	const next = Math.min(filteredItems.value.length - 1, Math.max(0, (activeIndex.value < 0 ? 0 : activeIndex.value) + delta))
	activeId.value = filteredItems.value[next].id
}

function updateViewportWidth() { viewportWidth.value = window.innerWidth }

async function toggleBrowserFullscreen() {
	if (document.fullscreenElement) await document.exitFullscreen()
	else await document.querySelector<HTMLElement>('.culling-workspace')?.requestFullscreen()
}

function updateFullscreenState() { browserFullscreen.value = document.fullscreenElement !== null }

function onKeydown(event: KeyboardEvent) {
	if (event.key === 'Escape' && focusMode.value) { event.preventDefault(); focusMode.value = false; return }
	const target = event.target as HTMLElement
	if (target.matches('input, textarea, select, button, [contenteditable="true"]')) return
	if (event.key.toLowerCase() === 'f' && !hasCommandModifier(event)) { event.preventDefault(); focusMode.value = !focusMode.value; return }
	const action = cullingShortcut(event)
	if (action === null) return
	event.preventDefault()
	applyShortcut(action)
}

watch(focusMode, focused => (focused ? cullingStage.value : focusButton.value?.$el)?.focus({ preventScroll: true }), { flush: 'post' })

function applyShortcut(action: NonNullable<ReturnType<typeof cullingShortcut>>) {
	switch (action.type) {
		case 'move': moveActive(action.delta); break
		case 'rating': mutate({ rating: action.rating }); break
		case 'toggle-pick': mutate({ pick: stateFor(activeId.value ?? 0).pick === 'pick' ? 'none' : 'pick' }); break
		case 'toggle-reject': mutate({ pick: stateFor(activeId.value ?? 0).pick === 'reject' ? 'none' : 'reject' }); break
		case 'undo': undo(); break
		case 'toggle-selection': if (activeId.value !== null) toggleSelected(activeId.value); break
	}
}

onMounted(() => {
	window.addEventListener('keydown', onKeydown)
	window.addEventListener('resize', updateViewportWidth, { passive: true })
	document.addEventListener('fullscreenchange', updateFullscreenState)
	loadSavedViews()
	loadSemanticStatus()
	loadPage(true)
})
onBeforeUnmount(() => {
	disposed = true
	controller?.abort()
	window.removeEventListener('keydown', onKeydown)
	window.removeEventListener('resize', updateViewportWidth)
	document.removeEventListener('fullscreenchange', updateFullscreenState)
})
</script>

<template>
	<section class="culling-workspace" :class="{ 'culling-workspace--focus': focusMode, 'culling-workspace--chrome-hidden': !chromeVisible }" aria-labelledby="culling-title">
		<CullingHeader :title="gallery.title"
			:progress="progress"
			:count="items.length"
			@exit="emit('exit')" />

		<div class="culling-toolbar" :aria-label="t('proofing_gallery', 'Culling tools')">
			<div class="culling-toolbar__primary">
				<NcButton variant="tertiary" :disabled="!undoStack.length || saving" @click="undo">
					{{ t('proofing_gallery', 'Undo') }}
				</NcButton>
				<OwnerSortControl v-model="sortBy"
					v-model:direction="sortDirection"
					:options="mediaSortOptions()"
					:label="t('proofing_gallery', 'Sort files')"
					name="cullingSort"
					@change="loadPage(true)" />
				<NcButton variant="tertiary" :aria-expanded="secondaryToolsOpen" @click="secondaryToolsOpen = !secondaryToolsOpen">
					{{ t('proofing_gallery', 'Tools') }}
				</NcButton>
				<NcButton ref="focusButton"
					variant="tertiary"
					:aria-pressed="focusMode"
					@click="focusMode = !focusMode">
					{{ focusMode ? t('proofing_gallery', 'Exit focus') : t('proofing_gallery', 'Focus') }}
				</NcButton>
				<NcButton variant="tertiary" :aria-pressed="browserFullscreen" @click="toggleBrowserFullscreen">
					{{ browserFullscreen ? t('proofing_gallery', 'Exit fullscreen') : t('proofing_gallery', 'Fullscreen') }}
				</NcButton>
				<span class="culling-save" role="status">{{ saving ? t('proofing_gallery', 'Saving…') : failure ? t('proofing_gallery', 'Needs attention') : t('proofing_gallery', 'Saved') }}</span>
			</div>
			<div v-show="secondaryToolsOpen" class="culling-toolbar__secondary">
				<form v-if="semanticEnabled"
					class="semantic-search"
					role="search"
					@submit.prevent="runSemanticSearch">
					<label><span>{{ semanticProvider === 'https' ? t('proofing_gallery', 'Describe a scene') : t('proofing_gallery', 'Search filenames and metadata') }}</span><input v-model="semanticQuery" type="search" :placeholder="semanticProvider === 'https' ? t('proofing_gallery', 'e.g. family at sunset') : t('proofing_gallery', 'e.g. ceremony or IMG_2048')"></label>
					<NcButton type="submit" variant="tertiary" :disabled="semanticQuery.trim().length < 2 || semanticWorking">
						{{ t('proofing_gallery', 'Find') }}
					</NcButton>
					<NcButton v-if="semanticMatches !== null"
						type="button"
						variant="tertiary"
						@click="semanticMatches = null; semanticQuery = ''">
						{{ t('proofing_gallery', 'Clear') }}
					</NcButton>
					<NcButton type="button"
						variant="tertiary"
						:disabled="semanticWorking"
						@click="queueSemanticIndex">
						{{ t('proofing_gallery', 'Build search index') }}
					</NcButton>
				</form>
				<label><span>{{ t('proofing_gallery', 'Rating') }}</span><select v-model.number="ratingFilter" name="cullingRating"><option :value="-1">{{ t('proofing_gallery', 'All') }}</option><option v-for="rating in 6" :key="rating - 1" :value="rating - 1">{{ rating - 1 }} ★</option></select></label>
				<label><span>{{ t('proofing_gallery', 'Decision') }}</span><select v-model="pickFilter" name="cullingDecision"><option value="all">{{ t('proofing_gallery', 'All') }}</option><option value="pick">{{ t('proofing_gallery', 'Picks') }}</option><option value="reject">{{ t('proofing_gallery', 'Rejects') }}</option><option value="none">{{ t('proofing_gallery', 'Undecided') }}</option></select></label>
				<label><span>{{ t('proofing_gallery', 'Client') }}</span><select v-model="clientFilter" name="cullingClient"><option value="all">{{ t('proofing_gallery', 'All') }}</option><option value="chosen">{{ t('proofing_gallery', 'Chosen or liked') }}</option><option value="commented">{{ t('proofing_gallery', 'Commented') }}</option></select></label>
				<label><span>{{ t('proofing_gallery', 'Color') }}</span><select v-model="colorFilter" name="cullingColor"><option value="all">{{ t('proofing_gallery', 'All') }}</option><option v-for="color in CULLING_COLORS" :key="color.value" :value="color.value">{{ color.label }}</option></select></label>

				<label class="saved-view"><span>{{ t('proofing_gallery', 'Saved view') }}</span><select v-model="activeViewId" name="savedView" @change="applySavedView"><option value="">{{ t('proofing_gallery', 'Choose…') }}</option><option v-for="view in savedViews" :key="view.id" :value="view.id">{{ view.name }}</option></select></label>
				<NcButton variant="tertiary" :disabled="viewWorking" @click="saveCurrentView">
					{{ t('proofing_gallery', 'Save view') }}
				</NcButton>
				<NcButton v-if="activeViewId"
					variant="tertiary"
					:disabled="viewWorking"
					:aria-label="t('proofing_gallery', 'Delete saved view')"
					@click="deleteSavedView">
					<CloseIcon :size="18" />
				</NcButton>
				<NcButton variant="tertiary" :aria-expanded="showShortcuts" @click="showShortcuts = !showShortcuts">
					{{ t('proofing_gallery', 'Shortcuts') }}
				</NcButton>
				<NcButton variant="tertiary" :aria-expanded="xmpOpen" @click="openXmp">
					{{ t('proofing_gallery', 'XMP sync') }}
				</NcButton>
				<NcButton variant="tertiary" :aria-expanded="guestOpen" @click="openGuestSignals()">
					{{ t('proofing_gallery', 'Client signal') }}
				</NcButton>
				<label class="filmstrip-layout"><span>{{ t('proofing_gallery', 'Filmstrip') }}</span><select v-model="filmstripPlacement" name="filmstripPlacement" @change="saveFilmstripPlacement"><option value="auto">{{ t('proofing_gallery', 'Automatic') }}</option><option value="side">{{ t('proofing_gallery', 'Right side') }}</option><option value="bottom">{{ t('proofing_gallery', 'Below') }}</option></select></label>
				<label class="filmstrip-size"><span>{{ t('proofing_gallery', 'Filmstrip size') }}</span><input v-model.number="filmstripSize"
					name="filmstripSize"
					type="range"
					min="88"
					max="220"
					step="8"
					@change="saveFilmstripPlacement"></label>
			</div>
		</div>
		<div v-if="showShortcuts" class="shortcut-sheet">
			<span><kbd>←</kbd><kbd>→</kbd> {{ t('proofing_gallery', 'Navigate') }}</span><span><kbd>0–5</kbd> {{ t('proofing_gallery', 'Rate') }}</span><span><kbd>P</kbd> {{ t('proofing_gallery', 'Pick') }}</span><span><kbd>X</kbd> {{ t('proofing_gallery', 'Reject') }}</span><span><kbd>F</kbd> {{ t('proofing_gallery', 'Focus') }}</span><span><kbd>{{ t('proofing_gallery', 'Space') }}</kbd> {{ t('proofing_gallery', 'Select') }}</span><span><kbd>{{ t('proofing_gallery', 'Ctrl/⌘ Z') }}</kbd> {{ t('proofing_gallery', 'Undo') }}</span>
		</div>
		<section v-if="xmpOpen" class="xmp-sync" aria-labelledby="xmp-sync-title">
			<header>
				<div>
					<h3 id="xmp-sync-title">
						{{ t('proofing_gallery', 'Resolve App and XMP') }}
					</h3><p>{{ t('proofing_gallery', 'Works on XMP sidecar files; your images are never changed.') }}</p>
				</div>
				<NcButton variant="tertiary" :disabled="xmpWorking" @click="runXmp('report', true)">
					{{ t('proofing_gallery', 'Scan again') }}
				</NcButton>
			</header>
			<div v-if="xmpWorking && !xmpReport" class="xmp-sync__loading">
				<NcLoadingIcon :size="24" /> {{ t('proofing_gallery', 'Scanning sidecars…') }}
			</div>
			<template v-else-if="xmpReport">
				<div class="xmp-sync__summary">
					<strong>{{ xmpReport.items.filter(item => item.differences?.length).length }}</strong><span>{{ t('proofing_gallery', 'differences') }}</span><strong>{{ xmpReport.items.filter(item => item.conflict).length }}</strong><span>{{ t('proofing_gallery', 'ETag conflicts') }}</span><strong>{{ xmpReport.items.length }} / {{ xmpReport.total }}</strong><span>{{ t('proofing_gallery', 'scanned recursively') }}</span>
				</div>
				<ul v-if="xmpReport.items.some(item => item.differences?.length || item.error)" class="xmp-sync__items">
					<li v-for="item in xmpReport.items.filter(entry => entry.differences?.length || entry.error).slice(0, 12)" :key="item.fileId">
						<span><strong>{{ item.name || `#${item.fileId}` }}</strong><small v-if="item.error">{{ item.error }}</small><small v-else>{{ item.differences?.join(' · ') }}<template v-if="item.conflict"> · {{ t('proofing_gallery', 'changed after last sync') }}</template></small></span><i :class="{ conflict: item.conflict }" />
					</li>
				</ul>
				<div class="xmp-sync__merge">
					<p>{{ t('proofing_gallery', 'For a field-wise merge, choose the source of truth for each value.') }}</p><label>{{ t('proofing_gallery', 'Rating') }}<select v-model="xmpChoices.rating" name="xmpRatingSource"><option value="app">{{ t('proofing_gallery', 'App') }}</option><option value="xmp">{{ t('proofing_gallery', 'XMP') }}</option></select></label><label>{{ t('proofing_gallery', 'Color') }}<select v-model="xmpChoices.color" name="xmpColorSource"><option value="app">{{ t('proofing_gallery', 'App') }}</option><option value="xmp">{{ t('proofing_gallery', 'XMP') }}</option></select></label><label>{{ t('proofing_gallery', 'Decision') }}<select v-model="xmpChoices.pick" name="xmpPickSource"><option value="app">{{ t('proofing_gallery', 'App') }}</option><option value="xmp">{{ t('proofing_gallery', 'XMP') }}</option></select></label>
				</div>
				<GalleryHelpTopic topic="xmp" />
				<div class="xmp-sync__actions">
					<NcButton :disabled="xmpWorking" @click="runXmp('app', false)">
						{{ t('proofing_gallery', 'Use App values') }}
					</NcButton><NcButton :disabled="xmpWorking" @click="runXmp('xmp', false)">
						{{ t('proofing_gallery', 'Use XMP values') }}
					</NcButton><NcButton variant="primary" :disabled="xmpWorking" @click="runXmp('merge', false)">
						{{ t('proofing_gallery', 'Apply field-wise merge') }}
					</NcButton>
				</div>
				<p class="xmp-sync__notice">
					{{ t('proofing_gallery', 'Unknown XMP namespaces are preserved. Guest feedback is never written automatically.') }}
				</p>
			</template>
		</section>
		<section v-if="guestOpen" class="guest-signal" aria-labelledby="guest-signal-title">
			<header>
				<div>
					<h3 id="guest-signal-title">
						{{ t('proofing_gallery', 'Client signal') }}
					</h3><p>{{ t('proofing_gallery', 'Private feedback from your clients; guests never see each other’s ratings.') }}</p>
				</div>
				<NcButton variant="tertiary" :disabled="guestWorking" @click="openGuestSignals(true)">
					{{ t('proofing_gallery', 'Refresh') }}
				</NcButton>
			</header>
			<div v-if="guestWorking && !guestRatings.length" class="xmp-sync__loading">
				<NcLoadingIcon :size="24" /> {{ t('proofing_gallery', 'Loading private ratings…') }}
			</div>
			<div v-else-if="!guestRatings.length" class="guest-signal__empty">
				{{ t('proofing_gallery', 'No client ratings have been submitted yet.') }}
			</div>
			<template v-else>
				<div class="guest-signal__summary">
					<strong>{{ guestRatingsTotal }}</strong><span>{{ t('proofing_gallery', 'rated photographs') }}</span><strong>{{ guestRatings.reduce((sum, item) => sum + item.count, 0) }}</strong><span>{{ t('proofing_gallery', 'private ratings on this page') }}</span>
				</div>
				<ul class="guest-signal__items">
					<li v-for="aggregate in guestRatings" :key="aggregate.fileId" :class="{ selected: selectedIds.includes(aggregate.fileId) }">
						<button type="button" :aria-pressed="selectedIds.includes(aggregate.fileId)" @click="toggleSelected(aggregate.fileId)">
							<span><strong>{{ items.find(item => item.id === aggregate.fileId)?.name || `#${aggregate.fileId}` }}</strong><small>{{ aggregate.count }} · Ø {{ aggregate.average.toFixed(1) }} <StarIcon :size="11" class="inline-star" /> · {{ aggregate.picks.pick }} <CheckIcon :size="11" class="inline-pick" /> · {{ aggregate.picks.reject }} <CloseIcon :size="11" class="inline-reject" /></small></span><b>{{ Math.round(aggregate.average) }}<StarIcon :size="11" class="inline-star" /></b>
						</button>
						<details class="studio-disclosure studio-disclosure--inline">
							<summary>{{ t('proofing_gallery', 'Show individual ratings') }}</summary><span v-for="individual in aggregate.individuals" :key="`${individual.actorKind}:${individual.actorUid ?? individual.guestId ?? 'unknown'}`">{{ individual.name }} · {{ individual.rating }} <StarIcon :size="10" class="inline-star" /> · {{ individual.pick }}</span>
						</details>
					</li>
				</ul>
				<NcButton v-if="guestRatingsCursor"
					variant="tertiary"
					:disabled="guestWorking"
					@click="loadMoreGuestSignals">
					{{ t('proofing_gallery', 'Load more ratings') }}
				</NcButton>
				<div class="guest-signal__actions">
					<NcButton :disabled="guestWorking" @click="buildGuestPlan">
						{{ selectedIds.length ? t('proofing_gallery', 'Preview selected') : t('proofing_gallery', 'Preview all') }}
					</NcButton>
					<span>{{ t('proofing_gallery', 'A preview is required before owner culling changes.') }}</span>
				</div>
				<div v-if="guestPlan.length" class="guest-signal__plan">
					<h4>{{ t('proofing_gallery', 'Promotion preview') }}</h4>
					<div v-for="plan in guestPlan" :key="plan.fileId">
						<strong>{{ items.find(item => item.id === plan.fileId)?.name || `#${plan.fileId}` }}</strong><span>{{ plan.owner.rating }}<StarIcon :size="11" class="inline-star" /> / {{ plan.owner.pick }} <ArrowRightIcon :size="11" /> {{ plan.target.rating }}<StarIcon :size="11" class="inline-star" /> / {{ plan.target.pick }}</span>
					</div>
					<NcButton variant="primary" :disabled="guestWorking" @click="applyGuestPlan">
						{{ t('proofing_gallery', 'Apply to owner culling') }}
					</NcButton>
				</div>
				<p class="xmp-sync__notice">
					{{ t('proofing_gallery', 'This action updates owner culling only. XMP changes still require the separate XMP sync.') }}
				</p>
			</template>
		</section>

		<div v-if="loading" class="culling-status">
			<NcLoadingIcon :size="30" /> {{ indexing ? t('proofing_gallery', 'Preparing the media index…') : t('proofing_gallery', 'Loading review workspace…') }}
		</div>
		<div v-else-if="failure && !items.length" class="culling-status">
			<p>{{ t('proofing_gallery', 'The workspace needs another try.') }}</p><NcButton @click="loadPage(true)">
				{{ t('proofing_gallery', 'Try again') }}
			</NcButton>
		</div>
		<div v-else-if="!items.length" class="culling-status">
			<p>{{ t('proofing_gallery', 'No supported photos or videos were found.') }}</p>
		</div>
		<template v-else>
			<section ref="cullingStage"
				class="culling-stage"
				:class="`culling-stage--${effectiveFilmstripPlacement}`"
				:style="{ '--filmstrip-size': `${filmstripSize}px` }"
				tabindex="-1"
				:aria-label="t('proofing_gallery', 'Use the arrow keys to move between photos')">
				<CullingLoupe
					v-if="activeItem"
					:item="activeItem"
					:state="stateFor(activeItem.id)"
					:index="activeIndex"
					:count="filteredItems.length"
					:preview-url="ownerPreviewUrl(gallery.id, activeItem.id, 1600, 1200, 'fit')"
					:colors="CULLING_COLORS"
					:client="clientFeedback[activeItem.id]"
					:gallery-id="gallery.id"
					@navigate="moveActive"
					@mutate="mutate"
					@toggle-chrome="chromeVisible = !chromeVisible" />
				<CullingFilmstrip
					:items="filteredItems"
					:states="states"
					:client="clientFeedback"
					:active-id="activeId"
					:selected-ids="selectedIds"
					:placement="effectiveFilmstripPlacement"
					:size="filmstripSize"
					:preview-url="fileId => ownerPreviewUrl(gallery.id, fileId, 360, 260)"
					:has-more="cursor !== null"
					:loading-more="loadingMore"
					@focus="select"
					@select="toggleSelected"
					@load-more="loadPage(false)" />
			</section>
			<div class="culling-selection">
				<span>{{ t('proofing_gallery', '{visible} visible · {loaded} of {total} loaded', { visible: filteredItems.length, loaded: items.length, total }) }}</span><span v-if="selectedIds.length">{{ t('proofing_gallery', '{count} selected', { count: selectedIds.length }) }} <button type="button" @click="selectedIds = []">{{ t('proofing_gallery', 'Clear') }}</button></span>
			</div>
			<div v-if="loadingMore" class="culling-status culling-status--more">
				<NcLoadingIcon :size="20" /> {{ t('proofing_gallery', 'Loading more photographs…') }}
			</div>
		</template>
	</section>
</template>

<style src="./styles/CullingWorkspace.css"></style>
