import type { PublicReviewState } from '../publicTypes.ts'
import { reviewIsOpen } from '../domain/publicGalleryStatus.ts'
import { selectionCorrection } from '../domain/selectionRules.ts'
import { computed } from 'vue'
import type { Ref } from 'vue'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { PublicEffectiveTheme } from './usePublicAppearance.ts'

type PublicPanel = 'menu' | 'view' | 'pages' | 'download' | 'selection' | null

// Props for the gallery controls (view, sort, download and selection menus) derived from the page state.
export function usePublicGalleryControls(state: {
	total: Ref<number>
	currentPage: Ref<number>
	visiblePageCount: Ref<number>
	mobileViewport: Ref<boolean>
	activePanel: Ref<PublicPanel>
	scope: Ref<{ viewMode?: string } | null>
	sortOverride: Ref<boolean>
	settings: Ref<GallerySettings>
	galleryEmpty: Ref<boolean>
	downloadScope: Ref<GallerySettings['delivery']['downloadScope']>
	selectedIds: Ref<number[]>
	savingSelection: Ref<boolean>
	effectiveTheme: Ref<PublicEffectiveTheme>
	eventAlbumRoot: Ref<boolean>
	/** A delivered (completed) gallery no longer takes selections; choosing remains only for downloads. */
	delivered: Ref<boolean>
	review: Ref<PublicReviewState>
	collaborationError: Ref<string>
}) {
	return computed(() => {
		const settings = state.settings.value
		const collaboration = settings.mode === 'collaboration'
		const canSaveSelection = collaboration && settings.review?.selections !== false && !state.delivered.value
			&& (!state.review.value.enabled || reviewIsOpen(state.review.value.current))
		return {
			total: state.total.value,
			page: state.currentPage.value,
			pageCount: state.visiblePageCount.value,
			mobile: state.mobileViewport.value,
			panel: state.activePanel.value,
			collection: state.scope.value?.viewMode === 'collection',
			sortOverride: state.sortOverride.value,
			canFolderGroup: state.scope.value?.viewMode === 'recursive',
			hasStory: !!settings.presentation.story.sections.length,
			downloadScope: state.galleryEmpty.value ? 'none' as const : state.downloadScope.value,
			selectedCount: state.selectedIds.value.length,
			contactSheet: settings.delivery?.contactSheet !== false,
			canSelect: !state.eventAlbumRoot.value && (['selection', 'all'].includes(settings.delivery.downloadScope) || canSaveSelection),
			canCompare: collaboration && state.selectedIds.value.length >= 2,
			canSaveSelection,
			saveAsDraft: state.review.value.enabled,
			selectionCorrection: state.review.value.enabled ? selectionCorrection(state.selectedIds.value.length, state.review.value.rules) : '',
			savingSelection: state.savingSelection.value,
			selectionError: state.collaborationError.value,
			theme: state.effectiveTheme.value,
			albumRoot: state.eventAlbumRoot.value,
			hasWatermark: !!(settings.presentation.watermarkText?.trim() || settings.presentation.watermarkImageAssetId),
			canShare: !state.galleryEmpty.value,
		}
	})
}
