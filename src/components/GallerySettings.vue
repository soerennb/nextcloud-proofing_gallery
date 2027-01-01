<script setup lang="ts">
import { useRecentlySaved } from '../composables/useRecentlySaved.ts'
import { confirmAction } from '../services/confirmAction.ts'
import { requestLifetime } from '../services/requestLifetime.ts'
import { useGalleryDraft } from '../composables/useGalleryDraft.ts'
import { FilePickerType, getFilePickerBuilder, showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import SourceMissingNotice from './SourceMissingNotice.vue'
import CompleteGalleryDialog from './CompleteGalleryDialog.vue'
import { AnimatePresence, motion, useReducedMotion } from 'motion-v'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Component } from 'vue'
import ArrowLeftIcon from 'vue-material-design-icons/ArrowLeft.vue'
import CheckAllIcon from 'vue-material-design-icons/CheckAll.vue'
import DotsHorizontalIcon from 'vue-material-design-icons/DotsHorizontal.vue'
import RefreshIcon from 'vue-material-design-icons/Refresh.vue'

import { availableGalleryWorkspaces, galleryTaskFromHash, galleryWorkspacePath, normalizeGalleryWorkspace } from '../domain/gallerySettingsOptions.ts'
import type { GalleryReviewArea, GalleryTaskArea, GalleryWorkspace } from '../domain/gallerySettingsOptions.ts'
import { useGalleryMediaCounts } from '../composables/useGalleryMediaCounts.ts'
import { useGalleryPresets } from '../composables/useGalleryPresets.ts'
import { fetchCollection, fetchDesignAssets, fetchGalleryMedia, fetchGalleryReadiness, fetchStoryMedia, restoreGallery, updateGallerySource, uploadDesignAsset } from '../services/galleryApi.ts'
import type { DesignAsset } from '../services/galleryApi.ts'
import { fetchEventDesignMedia, fetchEventSetup } from '../services/eventApi.ts'
import type { EventDesignScope, EventSetup } from '../services/eventApi.ts'
import type { Gallery, GalleryReadiness, MediaItem, SourceRebindReport } from '../types.ts'
import WorkspaceSkeleton from './WorkspaceSkeleton.vue'
// Workspaces load on demand; a short skeleton keeps the tab from flashing empty while its chunk arrives.
function lazyWorkspace<T extends Component>(loader: () => Promise<{ default: T }>) { return defineAsyncComponent<T>({ loader, loadingComponent: WorkspaceSkeleton, delay: 120 }) }
const CollectionContent = lazyWorkspace(() => import('./CollectionContent.vue'))
const CullingWorkspace = lazyWorkspace(() => import('./CullingWorkspace.vue'))
const FolderContent = lazyWorkspace(() => import('./FolderContent.vue'))
import GalleryWorkspaceNavigation from './GalleryWorkspaceNavigation.vue'
import GalleryKindChip from './GalleryKindChip.vue'
import GalleryReadinessPopover from './GalleryReadinessPopover.vue'
const SharingModal = defineAsyncComponent(() => import('./SharingModal.vue'))
import SourceRebindNotice from './SourceRebindNotice.vue'
import { galleryPhase, galleryPhaseLabel } from '../domain/galleryPhase.ts'
const GalleryClientViewSettings = defineAsyncComponent(() => import('./GalleryClientViewSettings.vue'))
const GalleryDesignWorkspace = lazyWorkspace(() => import('./workspaces/GalleryDesignWorkspace.vue'))
const GalleryOverviewWorkspace = lazyWorkspace(() => import('./workspaces/GalleryOverviewWorkspace.vue'))
const GalleryReviewWorkspace = lazyWorkspace(() => import('./workspaces/GalleryReviewWorkspace.vue'))
const GalleryShareWorkspace = lazyWorkspace(() => import('./workspaces/GalleryShareWorkspace.vue'))
const GallerySettingsWorkspace = lazyWorkspace(() => import('./workspaces/GallerySettingsWorkspace.vue'))

const props = defineProps<{ gallery: Gallery; backLabel?: string }>()
const emit = defineEmits<{ back: []; updated: [gallery: Gallery]; restored: [gallery: Gallery]; archive: []; deleted: []; 'workspace-mode': [immersive: boolean] }>()
const reduceMotion = useReducedMotion()

const availableTabs = computed(() => availableGalleryWorkspaces(props.gallery))
const activeTab = ref<GalleryWorkspace>(tabFromHash())
const initialTask = galleryTaskFromHash(window.location.hash, activeTab.value)
const focusedLinkId = ref(initialTask.linkId)
const taskArea = ref(initialTask.area)
const showCompletion = ref(false), rebinding = ref(false)
const sourceRebind = ref<SourceRebindReport | null>(null)
const showSharing = ref(false)
const designPreviewOpen = ref(false)
const clientView = ref<InstanceType<typeof GalleryClientViewSettings> | null>(null)
const designAssetUploading = ref<'logo' | 'watermark' | null>(null)
const designAssets = ref<DesignAsset[]>([])
const media = ref<MediaItem[]>([])
const mediaTotal = ref(0)
const mediaLoading = ref(true)
const missingStoryMediaIds = ref<number[]>([])
const serverReadiness = ref<GalleryReadiness | null>(null)
const readinessFailed = ref(false), restoring = ref(false)
const mediaCounts = useGalleryMediaCounts(computed(() => [props.gallery]), computed(() => true))
watch([() => props.gallery.mediaSummary, () => props.gallery.status], () => { void loadReadiness() })
// An autosave undo belongs to the workspace it came from; culling and others have their own.
watch(activeTab, () => dismissUndo())
const eventSetup = ref<EventSetup | null>(null)
const eventDesignScopes = ref<EventDesignScope[]>([])
const eventDesignScope = ref('shared')
const { draft, dirty, saving, saveState, serverRevision, conflictGallery, resetDraft, scheduleSave, save, flushSave, clearSaveTimer, dismissUndo } = useGalleryDraft({ gallery: () => props.gallery, updated: gallery => emit('updated', gallery), saved: () => { void loadReadiness() } })
const saveStateLabel = computed(() => ({
	saved: t('proofing_gallery', 'Saved'),
	pending: t('proofing_gallery', 'Changes pending'),
	saving: t('proofing_gallery', 'Saving…'),
	offline: t('proofing_gallery', 'Offline — changes are waiting'),
	error: t('proofing_gallery', 'Could not save'),
	conflict: t('proofing_gallery', 'Changed in another session'),
	invalid: t('proofing_gallery', 'Enter a gallery title'),
})[saveState.value])
// "Saved" only briefly after a save; otherwise the header stays quiet.
const recentlySaved = useRecentlySaved(computed(() => saveState.value === 'saving'), computed(() => saveState.value !== 'saved' && saveState.value !== 'saving'))
const storyMedia = computed(() => media.value.filter(item => !item.folder)); const previewMedia = computed(() => storyMedia.value.filter(item => item.mimeType.startsWith('image/')).slice(0, 8))
const readinessLabels = computed<Record<GalleryReadiness['checks'][number]['code'], string>>(() => ({
	source_readable: t('proofing_gallery', 'Photo source is available'),
	media_available: props.gallery.settings.delivery.guestUploads && !props.gallery.mediaSummary.total ? t('proofing_gallery', 'Guests can add the first photos') : t('proofing_gallery', 'At least one image or video is available'),
	publishing_allowed: t('proofing_gallery', 'Publishing is allowed'),
	collection_complete: t('proofing_gallery', 'All collection files are available'),
	artwork_scoped: t('proofing_gallery', 'Cover and logo come from this gallery’s photos'),
	brand_visible: t('proofing_gallery', 'Clients see your studio name or logo'),
}))
const blockedReadinessLabels: Partial<Record<GalleryReadiness['checks'][number]['code'], string>> = {
	source_readable: t('proofing_gallery', 'The photo source is unavailable.'),
	media_available: t('proofing_gallery', 'Add at least one photo or video before publishing.'),
	publishing_allowed: t('proofing_gallery', 'Publishing is disabled.'),
	artwork_scoped: t('proofing_gallery', 'Choose artwork that is available to this gallery.'),
	brand_visible: t('proofing_gallery', 'Add a studio name or logo so clients know who made the gallery.'),
}
// Where each blocker is solved; publishing permission is an administrator setting with no place here.
const readinessFixes: Partial<Record<GalleryReadiness['checks'][number]['code'], () => void>> = {
	source_readable: () => props.gallery.permissions.role === 'owner' ? void chooseSource() : undefined,
	media_available: () => navigateToLink('photos'),
	collection_complete: () => navigateToLink('photos'),
	artwork_scoped: () => navigateToLink('design'),
	brand_visible: () => navigateToLink('design'),
}
const eventReadinessLabels: Record<string, string> = {
	folders_classified: t('proofing_gallery', 'Folder visibility is assigned'),
	private_deliveries: t('proofing_gallery', 'Private folders have recipients'),
	recipient_contacts: t('proofing_gallery', 'Required email addresses are present'),
	privacy_scopes: t('proofing_gallery', 'Folder scopes do not overlap'),
}
const readiness = computed(() => {
	const checks = props.gallery.deliveryMode === 'event' && eventSetup.value
		? eventSetup.value.readiness.checks.map(check => ({
				label: eventReadinessLabels[check.code] ?? check.code,
				state: check.state,
				fix: () => navigateToLink('share'),
			}))
		: (serverReadiness.value?.checks ?? []).map(check => ({
				label: check.state !== 'ready' ? blockedReadinessLabels[check.code] ?? readinessLabels.value[check.code] : readinessLabels.value[check.code],
				state: check.state,
				fix: readinessFixes[check.code],
			}))
	const saved = !dirty.value && saveState.value === 'saved'
	return [...checks, { label: saved ? t('proofing_gallery', 'All changes are saved') : saveStateLabel.value, state: saved ? 'ready' : 'blocked' }]
})
const isArchived = computed(() => props.gallery.status === 'archived')
const publishReady = computed(() => serverReadiness.value !== null && readiness.value.every(item => item.state !== 'blocked'))
const readinessStatus = computed(() => {
	if (readinessFailed.value) return t('proofing_gallery', 'Readiness check failed')
	if (!serverReadiness.value) return t('proofing_gallery', 'Checking readiness…')
	if (publishReady.value) return t('proofing_gallery', 'Ready')
	return t('proofing_gallery', 'Checklist: {count} open', { count: readiness.value.filter(item => item.state === 'blocked').length })
})
const nextStep = computed(() => {
	const gallery = props.gallery
	if (isArchived.value) return null
	if (gallery.source.state === 'missing' && gallery.permissions.role === 'owner') {
		return { label: t('proofing_gallery', 'Choose another folder'), action: chooseSource }
	}
	if (gallery.deliveryMode === 'event' && canOpen('share')) {
		return { label: t('proofing_gallery', 'Continue event delivery'), tab: 'share' as const }
	}
	if (gallery.status === 'draft') return draftNextStep()
	// The header's one action follows the gallery's state, never the open tab, so its word and weight stay put;
	// completing a gallery lives on the Review tab's completion card. On its own tab the action steps aside.
	const waiting = (gallery.attention?.submittedReviews ?? 0) > 0 || (gallery.attention?.openSelections ?? 0) > 0
	if ((waiting || gallery.workflowState === 'response_received') && canOpen('review')) {
		return { label: t('proofing_gallery', 'Review client results'), tab: 'review' as const }
	}
	const share = availableTabs.value.find(item => item.id === 'share')
	return share ? { label: share.label, tab: 'share' as const } : null
})

function canOpen(tab: GalleryWorkspace) {
	return availableTabs.value.some(item => item.id === tab)
}

function draftNextStep() {
	const blocked = serverReadiness.value?.checks.filter(check => check.state === 'blocked') ?? []
	if (blocked.some(check => check.code === 'media_available') && canOpen('photos')) {
		return { label: t('proofing_gallery', 'Add photos'), tab: 'photos' as const }
	}
	if (blocked.some(check => check.code === 'artwork_scoped') && canOpen('design')) {
		return { label: t('proofing_gallery', 'Edit artwork'), tab: 'design' as const }
	}
	return publishReady.value && canOpen('share') ? { label: t('proofing_gallery', 'Publish gallery'), action: openSharing } : null
}

function runNextStep() {
	const step = nextStep.value
	if (step?.tab) navigateToLink(step.tab)
	else void step?.action?.()
}

async function restoreArchivedGallery() {
	if (restoring.value || !isArchived.value || !props.gallery.permissions.canArchive) return
	restoring.value = true
	try {
		if (!await flushSave()) return
		emit('restored', await restoreGallery(props.gallery.id))
		showSuccess(t('proofing_gallery', 'Gallery restored.'))
	} catch {
		showError(t('proofing_gallery', 'The gallery could not be restored.'))
	} finally {
		restoring.value = false
	}
}
const {
	presets,
	presetsLoading,
	presetSaving,
	selectedPresetId,
	presetName,
	loadPresets,
	selectPreset,
	applySelectedPreset,
	saveNewPreset,
	updateSelectedPreset,
	removeSelectedPreset,
} = useGalleryPresets({
	gallery: () => props.gallery,
	settings: () => draft.settings,
	dirty,
	resetDraft,
	onUpdated: gallery => emit('updated', gallery),
})

watch(() => props.gallery, gallery => {
	if (gallery.revision < serverRevision.value) return
	if (dirty.value) {
		if (gallery.revision > serverRevision.value) { conflictGallery.value = gallery; saveState.value = 'conflict' }
		return
	}
	resetDraft(gallery)
	loadMedia()
})

watch(availableTabs, tabs => {
	if (!tabs.some(tab => tab.id === activeTab.value)) setTab('overview', 'replace')
})

function tabFromHash(): GalleryWorkspace {
	const workspace = normalizeGalleryWorkspace(window.location.hash.split('/')[2])
	return availableTabs.value.some(item => item.id === workspace) ? workspace : 'overview'
}

function setTab(tab: GalleryWorkspace, historyMode: 'push' | 'replace' = 'push') {
	const routeGallery = window.location.hash.match(/^#gallery\/(\d+)/)
	if (!routeGallery || Number(routeGallery[1]) !== props.gallery.id) return
	const target = availableTabs.value.some(item => item.id === tab) ? tab : 'overview'
	activeTab.value = target
	emit('workspace-mode', target === 'cull')
	const path = galleryWorkspacePath(props.gallery.id, target, taskArea.value, focusedLinkId.value)
	if (window.location.hash !== path) history[historyMode === 'push' ? 'pushState' : 'replaceState'](null, '', path)
}

function navigateToLink(tab: GalleryWorkspace, linkId?: number, area: GalleryTaskArea = 'round') {
	focusedLinkId.value = linkId ?? null
	taskArea.value = area
	setTab(tab)
}

function syncTabFromHistory() {
	queueMicrotask(() => {
		const tab = tabFromHash()
		const task = galleryTaskFromHash(window.location.hash, tab)
		focusedLinkId.value = task.linkId
		taskArea.value = task.area
		setTab(tab, 'replace')
	})
}

async function leave() {
	const saved = await flushSave()
	if (!saved && dirty.value && !await confirmAction({
		name: t('proofing_gallery', 'Leave without saving?'),
		message: t('proofing_gallery', 'Some changes could not be saved. If you leave now, they are lost.'),
		confirmLabel: t('proofing_gallery', 'Leave anyway'),
		destructive: true,
	})) return
	emit('back')
}

function beforeUnload(event: BeforeUnloadEvent) {
	if (!dirty.value) return
	event.preventDefault()
	event.returnValue = ''
}

const mediaRequests = requestLifetime()
const designRequests = requestLifetime()
async function loadMedia() {
	const request = mediaRequests.begin()
	mediaLoading.value = true
	try {
		if (props.gallery.deliveryMode === 'event') {
			const page = await fetchEventDesignMedia(props.gallery.id, eventDesignScope.value)
			if (!request.current()) return
			eventDesignScopes.value = page.scopes
			eventDesignScope.value = page.activeScope ?? 'shared'
			media.value = page.items
			mediaTotal.value = page.total
			const loaded = new Set(page.items.map(item => item.id))
			missingStoryMediaIds.value = [...new Set(draft.settings.presentation.story.sections.flatMap(section => section.mediaIds))].filter(id => !loaded.has(id))
			return
		}
		if (props.gallery.sourceType === 'collection') {
			const collection = await fetchCollection(props.gallery.id)
			if (!request.current()) return
			media.value = collection.items.filter(item => item.state === 'available').map(item => ({
				id: item.fileId,
				name: item.name,
				mimeType: item.mimeType,
				size: item.size,
				modifiedAt: item.modifiedAt,
				etag: item.etag,
				folder: false,
				sourceGalleryId: item.sourceGalleryId,
				sourceGalleryTitle: item.sourceGalleryTitle ?? undefined,
			}))
			mediaTotal.value = collection.items.length
			await loadStoryReferences(request.current)
			return
		}
		const page = props.gallery.source.state === 'missing' ? { items: [], total: 0 } : await fetchGalleryMedia(props.gallery.id, 60)
		if (!request.current()) return
		media.value = page.items
		mediaTotal.value = page.total
		await loadStoryReferences(request.current)
	} catch {
		if (!request.current()) return
		media.value = []
		mediaTotal.value = 0
	} finally {
		if (request.current()) mediaLoading.value = false
	}
}

async function loadStoryReferences(current: () => boolean) {
	const referenced = [...new Set(draft.settings.presentation.story.sections.flatMap(section => section.mediaIds))]
	const loaded = new Set(media.value.map(item => item.id))
	const missing = referenced.filter(id => !loaded.has(id))
	if (missing.length === 0) { missingStoryMediaIds.value = []; return }
	try {
		const resolved = await fetchStoryMedia(props.gallery.id, missing)
		if (!current()) return
		const byId = new Map(media.value.map(item => [item.id, item]))
		for (const item of resolved.items) byId.set(item.id, item)
		media.value = [...byId.values()]
		missingStoryMediaIds.value = resolved.missingIds
	} catch {
		if (current()) missingStoryMediaIds.value = missing
	}
}

async function searchDesignMedia(query: string): Promise<MediaItem[]> {
	const request = designRequests.begin()
	const normalized = query.trim().toLocaleLowerCase()
	if (props.gallery.deliveryMode === 'event') {
		const page = await fetchEventDesignMedia(props.gallery.id, eventDesignScope.value, query)
		if (!request.current()) return []
		eventDesignScopes.value = page.scopes
		mediaTotal.value = page.total
		return page.items
	}
	if (props.gallery.sourceType === 'collection') return storyMedia.value.filter(item => item.name.toLocaleLowerCase().includes(normalized)).slice(0, 60)
	const page = await fetchGalleryMedia(props.gallery.id, 60, 0, '', query)
	if (!request.current()) return []
	const byId = new Map(media.value.map(item => [item.id, item]))
	for (const item of page.items) byId.set(item.id, item)
	media.value = [...byId.values()]
	return page.items.filter(item => !item.folder)
}

async function selectEventDesignScope(scope: string) {
	eventDesignScope.value = scope
	await loadMedia()
}

let disposed = false
let readinessRequest = 0
async function loadReadiness() {
	const request = ++readinessRequest
	const id = props.gallery.id
	readinessFailed.value = false
	if (isArchived.value) return
	try {
		const [galleryReadiness, setup] = await Promise.all([
			fetchGalleryReadiness(id),
			props.gallery.deliveryMode === 'event' ? fetchEventSetup(id) : Promise.resolve(null),
		])
		if (disposed || request !== readinessRequest || props.gallery.id !== id) return
		serverReadiness.value = galleryReadiness
		eventSetup.value = setup
	} catch {
		if (disposed || request !== readinessRequest || props.gallery.id !== id) return
		serverReadiness.value = null
		eventSetup.value = null
		readinessFailed.value = true
	}
}

function collectionChanged() {
	loadMedia()
	void mediaCounts.refresh(true)
	void loadReadiness()
}

async function uploadAsset(kind: 'logo' | 'watermark', file: File) {
	if (designAssetUploading.value !== null) return
	designAssetUploading.value = kind
	try {
		const asset = await uploadDesignAsset(kind, file)
		designAssets.value = [asset, ...designAssets.value.filter(item => item.id !== asset.id)]
		if (kind === 'logo') {
			draft.settings.presentation.logoAssetId = asset.id
			draft.settings.presentation.logoMode = 'upload'
			draft.settings.presentation.logoBackground = 'light'
		} else {
			draft.settings.presentation.watermarkImageAssetId = asset.id
		}
		showSuccess(kind === 'logo'
			? t('proofing_gallery', 'Logo uploaded.')
			: t('proofing_gallery', 'Watermark uploaded.'))
	} catch {
		showError(t('proofing_gallery', 'The image could not be uploaded. Use a supported image up to 5 MiB.'))
	} finally {
		designAssetUploading.value = null
	}
}

async function loadDesignAssets() {
	try {
		designAssets.value = await fetchDesignAssets()
	} catch {
		designAssets.value = []
	}
}

async function chooseSource() {
	try {
		const nodes = await getFilePickerBuilder(t('proofing_gallery', 'Choose source folder'))
			.setMultiSelect(false)
			.allowDirectories()
			.setType(FilePickerType.Choose)
			.setCanPick(node => node.type === 'folder')
			.build()
			.pickNodes()
		const folder = nodes[0]
		if (folder?.fileid === undefined) {
			showError(t('proofing_gallery', 'The selected folder has no compatible file ID.'))
			return
		}
		rebinding.value = true
		const gallery = await updateGallerySource(props.gallery.id, folder.fileid)
		sourceRebind.value = gallery.sourceRebind
		emit('updated', gallery)
		await loadMedia()
		showSuccess(t('proofing_gallery', 'Source folder updated.'))
	} catch {
		if (rebinding.value) {
			showError(t('proofing_gallery', 'The source folder could not be updated.'))
		}
	} finally {
		rebinding.value = false
	}
}

defineExpose({ flushSave, currentRoute: () => galleryWorkspacePath(props.gallery.id, activeTab.value) })

async function openSharing() {
	if (await flushSave()) showSharing.value = true
}

function useServerVersion() {
	if (!conflictGallery.value) return
	const gallery = conflictGallery.value
	resetDraft(gallery)
	emit('updated', gallery)
}

function retrySave() {
	save(true).catch(() => {})
}

async function previewCompletion() {
	if (await flushSave() && !disposed && (activeTab.value === 'review' || activeTab.value === 'overview')) showCompletion.value = true
}

function handleOnline() {
	if (dirty.value && saveState.value === 'offline') scheduleSave(0)
}

function handleOffline() {
	if (dirty.value) saveState.value = 'offline'
}

onMounted(() => {
	setTab(activeTab.value, 'replace')
	resetDraft(); loadMedia(); loadReadiness(); loadPresets(); loadDesignAssets()
	window.addEventListener('beforeunload', beforeUnload)
	window.addEventListener('online', handleOnline)
	window.addEventListener('offline', handleOffline)
	window.addEventListener('popstate', syncTabFromHistory)
})
onBeforeUnmount(() => {
	disposed = true
	readinessRequest++
	mediaRequests.dispose()
	designRequests.dispose()
	emit('workspace-mode', false)
	clearSaveTimer(); window.removeEventListener('beforeunload', beforeUnload)
	window.removeEventListener('online', handleOnline); window.removeEventListener('offline', handleOffline)
	window.removeEventListener('popstate', syncTabFromHistory)
})
</script>

<template>
	<div class="settings-page" :class="{ 'settings-page--workspace': activeTab === 'cull', 'settings-page--photos': activeTab === 'photos' }">
		<header v-if="activeTab !== 'cull'" class="settings-header">
			<div class="settings-header__identity">
				<button class="back-button" type="button" @click="leave">
					<ArrowLeftIcon :size="18" aria-hidden="true" />
					{{ backLabel ?? t('proofing_gallery', 'All galleries') }}
				</button>
				<h1 :title="gallery.title">
					{{ gallery.title }}
				</h1>
				<div class="project-meta">
					<span class="project-status" :data-phase="galleryPhase(gallery)">{{ galleryPhaseLabel(galleryPhase(gallery)) }}</span>
					<GalleryKindChip :gallery="gallery" />
					<!-- Readiness matters before publishing or when something blocks; a published, healthy gallery does not need a permanent "Ready". -->
					<GalleryReadinessPopover v-if="!isArchived && gallery.permissions.canManageAccess && (gallery.status === 'draft' || !publishReady)"
						:items="readiness"
						:status="readinessStatus"
						:ready="publishReady"
						:failed="readinessFailed"
						:loaded="serverReadiness !== null"
						@retry="loadReadiness" />
				</div>
			</div>
			<div class="settings-header__actions">
				<span v-if="gallery.permissions.role !== 'owner'" class="role-indicator">{{ gallery.permissions.role === 'editor' ? t('proofing_gallery', 'Shared by {owner} · You can edit', { owner: gallery.ownerUid }) : t('proofing_gallery', 'Shared by {owner} · View only', { owner: gallery.ownerUid }) }}</span>
				<div v-if="gallery.permissions.canEdit"
					class="save-indicator"
					:data-state="saveState"
					role="status"
					aria-live="polite">
					<span v-if="saveState !== 'saved' || recentlySaved" aria-hidden="true" class="save-indicator__glyph">
						<CheckAllIcon v-if="saveState === 'saved'" :size="16" />
						<RefreshIcon v-else-if="saveState === 'saving'" :size="16" class="save-indicator__spin" />
						<DotsHorizontalIcon v-else :size="16" />
					</span>
					<span v-if="saveState !== 'saved' || recentlySaved" class="save-indicator__label">{{ saveStateLabel }}</span>
				</div>
				<NcButton v-if="isArchived && gallery.permissions.canArchive"
					variant="primary"
					:disabled="restoring"
					:aria-describedby="gallery.shareToken ? 'archived-link-effect' : undefined"
					@click="restoreArchivedGallery">
					{{ t('proofing_gallery', 'Restore') }}
				</NcButton>
				<NcButton v-else-if="nextStep && nextStep.tab !== activeTab && !(activeTab === 'share' && gallery.status === 'draft')"
					class="next-gallery-action"
					variant="primary"
					@click="runNextStep">
					{{ nextStep.label }}
				</NcButton>
			</div>
		</header>
		<p v-if="isArchived && gallery.shareToken" id="archived-link-effect" class="archived-link-effect">
			{{ t('proofing_gallery', 'Restoring this gallery reactivates its suspended links.') }}
		</p>

		<GalleryWorkspaceNavigation v-if="activeTab !== 'cull'"
			:tabs="availableTabs"
			:active="activeTab"
			@select="navigateToLink">
			<template #end>
				<button class="back-button workspace-back" type="button" @click="leave">
					<ArrowLeftIcon :size="18" aria-hidden="true" />
					{{ backLabel ?? t('proofing_gallery', 'All galleries') }}
				</button>
			</template>
		</GalleryWorkspaceNavigation>

		<SourceRebindNotice v-if="sourceRebind" :report="sourceRebind" />

		<AnimatePresence mode="wait">
			<motion.div
				:key="activeTab"
				class="settings-content"
				:initial="reduceMotion ? { opacity: 0 } : { opacity: 0, x: 24 }"
				:animate="{ opacity: 1, x: 0 }"
				:exit="reduceMotion ? { opacity: 0 } : { opacity: 0, x: -18 }"
				:transition="{ duration: reduceMotion ? 0 : 0.2, ease: [0.2, 0.75, 0.25, 1] }">
				<GalleryClientViewSettings v-if="activeTab === 'photos' && gallery.source.state !== 'missing'"
					ref="clientView"
					v-model:settings="draft.settings"
					:gallery="gallery" />
				<GalleryOverviewWorkspace
					v-if="activeTab === 'overview'"
					:publish-ready="publishReady && canOpen('share')"
					:gallery="gallery"
					:settings="draft.settings"
					:preview-media="previewMedia"
					:rebinding="rebinding"
					@choose-source="chooseSource"
					@complete="previewCompletion"
					@navigate="setTab" />
				<SourceMissingNotice v-else-if="(activeTab === 'photos' || activeTab === 'cull') && gallery.sourceType === 'folder' && gallery.source.state === 'missing'" :can-choose="gallery.permissions.role === 'owner'" @choose="chooseSource" />
				<CollectionContent
					v-else-if="activeTab === 'photos' && gallery.sourceType === 'collection'"
					:gallery="gallery"
					@guest-order="clientView?.showOrder()"
					@changed="collectionChanged" />
				<FolderContent
					v-else-if="activeTab === 'photos' && gallery.sourceType === 'folder'"
					:gallery="gallery"
					@guest-order="clientView?.showOrder()"
					@changed="collectionChanged" />
				<CullingWorkspace
					v-else-if="activeTab === 'cull'"
					:gallery="gallery"
					@exit="setTab('photos')" />

				<GalleryDesignWorkspace
					v-else-if="activeTab === 'design'"
					v-model:title="draft.title"
					v-model:settings="draft.settings"
					:gallery="gallery"
					:media="storyMedia"
					:missing-story-media-ids="missingStoryMediaIds"
					:event-scopes="eventDesignScopes"
					:event-scope="eventDesignScope"
					:search-media="searchDesignMedia"
					:preview-open="designPreviewOpen"
					:asset-uploading="designAssetUploading"
					:assets="designAssets"
					@select-event-scope="selectEventDesignScope"
					@upload-asset="uploadAsset"
					@update:preview-open="designPreviewOpen = $event" />

				<GalleryShareWorkspace
					v-else-if="activeTab === 'share'"
					v-model:settings="draft.settings"
					:gallery="gallery"
					:can-publish="publishReady"
					:focused-link-id="focusedLinkId"
					:save-gallery-settings="flushSave"
					@open-sharing="openSharing"
					@event-setup-updated="eventSetup = $event"
					@navigate="navigateToLink"
					@updated="emit('updated', $event)" />

				<GalleryReviewWorkspace
					v-else-if="activeTab === 'review'"
					:key="`review-${taskArea}-${focusedLinkId}`"
					v-model:settings="draft.settings"
					:gallery="gallery"
					:focused-link-id="focusedLinkId"
					:focused-area="taskArea as GalleryReviewArea"
					@open-link-settings="linkId => navigateToLink('share', linkId)" />

				<GallerySettingsWorkspace
					v-else-if="activeTab === 'settings'"
					v-model:title="draft.title"
					v-model:settings="draft.settings"
					v-model:selected-preset-id="selectedPresetId"
					v-model:preset-name="presetName"
					:gallery="gallery"
					:section="taskArea"
					:presets="presets"
					:presets-loading="presetsLoading"
					:preset-saving="presetSaving"
					@select="section => navigateToLink('settings', undefined, section)"
					@archive="emit('archive')"
					@deleted="emit('deleted')"
					@select-preset="selectPreset"
					@apply-preset="applySelectedPreset"
					@save-preset="saveNewPreset"
					@update-preset="updateSelectedPreset"
					@remove-preset="removeSelectedPreset" />
			</motion.div>
		</AnimatePresence>

		<CompleteGalleryDialog v-if="showCompletion"
			:gallery-id="gallery.id"
			@cancel="showCompletion = false"
			@completed="gallery => { showCompletion = false; emit('updated', gallery) }" />

		<div v-if="saveState === 'error' || saveState === 'conflict'" class="save-problem" role="alert">
			<div>
				<strong>{{ saveStateLabel }}</strong>
				<span>{{ saveState === 'conflict'
					? t('proofing_gallery', 'Review the newer server version before continuing.')
					: t('proofing_gallery', 'Your changes remain in this browser.') }}</span>
			</div>
			<NcButton v-if="saveState === 'conflict'" @click="useServerVersion">
				{{ t('proofing_gallery', 'Load server version') }}
			</NcButton>
			<NcButton v-else
				variant="primary"
				:disabled="saving"
				@click="retrySave">
				{{ t('proofing_gallery', 'Try again') }}
			</NcButton>
		</div>

		<SharingModal
			:show="showSharing"
			:gallery="gallery"
			@close="showSharing = false"
			@updated="emit('updated', $event)" />
	</div>
</template>

<style src="./styles/GallerySettings.css"></style>
