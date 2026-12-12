<script setup lang="ts">
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import {
	IonButton,
	IonButtons,
	IonHeader,
	IonIcon,
	IonSearchbar,
	IonTitle,
	IonToolbar,
} from '@ionic/vue'
import { t } from '../l10n.ts'
import {
	chatbubblesOutline,
	chevronBackOutline,
	chevronForwardOutline,
	closeOutline,
	downloadOutline,
	ellipsisHorizontal,
	gitCompareOutline,
	searchOutline,
	trashOutline,
} from 'ionicons/icons'
import { nextTick, useTemplateRef, watch } from 'vue'
import type { PublicAppearancePreference, PublicEffectiveTheme } from '../composables/usePublicAppearance.ts'
import type { GalleryTitleMode } from '../domain/galleryTitlePresentation.ts'
import PublicAppearanceMenu from './PublicAppearanceMenu.vue'

const props = defineProps<{
	title: string
	titleMode: GalleryTitleMode
	studioName: string
	page: number
	pageCount: number
	searching: boolean
	selectionMode: boolean
	selectedCount: number
	canDownload: boolean
	/** A completed delivery leads with its own download on the page, so the header does not repeat it. */
	deliveryLeads?: boolean
	canSearch?: boolean
	/** After scrolling past a cinematic cover, the header carries the gallery title. */
	condensedTitle?: boolean
	canCompare: boolean
	collaboration: boolean
	configuredTheme: 'auto' | 'light' | 'dark'
	effectiveTheme: PublicEffectiveTheme
	searchTarget: 'photos' | 'albums'
	logoUrl?: string | null
}>()

const search = defineModel<string>('search', { required: true })
const appearance = defineModel<PublicAppearancePreference | null>('appearance', { required: true })
const emit = defineEmits<{
	search: []
	'toggle-search': []
	download: []
	compare: []
	more: [event: Event]
	navigate: [page: number]
	pages: []
	collaboration: []
	'finish-selection': []
	'clear-selection': []
}>()

const appearanceMenu = useTemplateRef<InstanceType<typeof PublicAppearanceMenu>>('appearanceMenu')
const moreButton = useTemplateRef<InstanceType<typeof IonButton>>('moreButton')

// The appearance choice opens from the options menu, anchored where that menu was opened.
function openAppearance() {
	const anchor = (moreButton.value?.$el as HTMLElement | undefined) ?? document.body
	const source = new CustomEvent('proofing-appearance-anchor')
	anchor.dispatchEvent(source)
	appearanceMenu.value?.show(source)
}

// The search field takes the focus when it opens (PublicApp returns it to the search button).
const searchbar = useTemplateRef<InstanceType<typeof IonSearchbar>>('searchbar')
watch(() => props.searching, async open => {
	await nextTick()
	if (open) {
		const element = searchbar.value?.$el as HTMLIonSearchbarElement | undefined
		// Ionic names its input "search text"; give it the visible placeholder as its name instead.
		const input = await element?.getInputElement()
		input?.setAttribute('aria-label', props.searchTarget === 'albums' ? t('proofing_gallery', 'Search albums') : t('proofing_gallery', 'Search by file name'))
		await element?.setFocus()
	}
})

// Escape works like the Cancel button: it clears the query and closes the field.
function closeSearch() {
	if (search.value !== '') {
		search.value = ''
		emit('search')
	}
	emit('toggle-search')
}

defineExpose({ openAppearance })
</script>

<template>
	<IonHeader class="gallery-app-header" translucent>
		<IonToolbar v-if="selectionMode" class="gallery-app-header__selection">
			<IonButtons slot="start">
				<!-- Done keeps the chosen photos; clearing them is a separate action with Undo. -->
				<IonButton :aria-label="t('proofing_gallery', 'Done choosing')" :title="t('proofing_gallery', 'Done choosing')" @click="emit('finish-selection')">
					<IonIcon slot="icon-only" aria-hidden="true" :icon="closeOutline" />
				</IonButton>
			</IonButtons>
			<!-- The bar at the bottom counts the photos; the header names the mode, so the count appears once. -->
			<IonTitle>{{ t('proofing_gallery', 'Choose photos') }}</IonTitle>
			<IonButtons slot="end">
				<IonButton v-if="selectedCount > 0" :aria-label="t('proofing_gallery', 'Clear selection')" @click="emit('clear-selection')">
					<IonIcon slot="icon-only" aria-hidden="true" :icon="trashOutline" />
				</IonButton>
				<!-- The compare glyph is unfamiliar, so this action keeps its word. -->
				<IonButton v-if="canCompare" class="gallery-app-header__compare" @click="emit('compare')">
					<IonIcon slot="start" aria-hidden="true" :icon="gitCompareOutline" />
					{{ t('proofing_gallery', 'Compare') }}
				</IonButton>
				<IonButton v-if="canDownload"
					:aria-label="t('proofing_gallery', 'Download')"
					:disabled="selectedCount === 0"
					@click="emit('download')">
					<IonIcon slot="icon-only" aria-hidden="true" :icon="downloadOutline" />
				</IonButton>
				<IonButton class="gallery-app-header__more" :aria-label="t('proofing_gallery', 'More options')" @click="emit('more', $event)">
					<IonIcon slot="icon-only" aria-hidden="true" :icon="ellipsisHorizontal" />
				</IonButton>
			</IonButtons>
		</IonToolbar>

		<template v-else>
			<IonToolbar v-if="searching" class="gallery-app-header__search">
				<IonSearchbar ref="searchbar"
					v-model="search"
					:placeholder="searchTarget === 'albums' ? t('proofing_gallery', 'Search albums') : t('proofing_gallery', 'Search by file name')"
					:cancel-button-text="t('proofing_gallery', 'Cancel')"
					show-cancel-button="always"
					@ion-input="emit('search')"
					@keydown.esc.prevent="closeSearch"
					@ion-cancel="emit('toggle-search')" />
			</IonToolbar>
			<IonToolbar v-else :class="{ 'gallery-app-header__toolbar--branded': logoUrl }">
				<IonButtons v-if="logoUrl"
					slot="start"
					class="gallery-app-header__brand">
					<img :src="logoUrl" :alt="t('proofing_gallery', 'Gallery logo')">
				</IonButtons>
				<IonTitle v-if="titleMode === 'compact' || studioName || condensedTitle" class="gallery-app-header__identity">
					<span v-if="studioName" class="gallery-app-header__studio">{{ studioName }}</span>
					<h1 v-if="titleMode === 'compact'" class="gallery-app-header__title">
						{{ title }}
					</h1>
					<span v-else-if="condensedTitle" class="gallery-app-header__title">{{ title }}</span>
				</IonTitle>
				<IonButtons slot="end">
					<IonButton v-if="canSearch !== false"
						class="gallery-app-header__search-toggle"
						:aria-label="searchTarget === 'albums' ? t('proofing_gallery', 'Search albums') : t('proofing_gallery', 'Search photos')"
						@click="emit('toggle-search')">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="searchOutline" />
					</IonButton>
					<!-- One labelled main action; share, appearance and the rest live in the options menu. -->
					<IonButton v-if="collaboration"
						class="gallery-app-header__main-action"
						:aria-label="t('proofing_gallery', 'Your feedback')"
						@click="emit('collaboration')">
						<IonIcon slot="start" aria-hidden="true" :icon="chatbubblesOutline" />
						<span class="gallery-app-header__label">{{ t('proofing_gallery', 'Feedback') }}</span>
					</IonButton>
					<IonButton v-else-if="canDownload && !deliveryLeads"
						class="gallery-app-header__main-action"
						:aria-label="t('proofing_gallery', 'Download')"
						@click="emit('download')">
						<IonIcon slot="start" aria-hidden="true" :icon="downloadOutline" />
						<span class="gallery-app-header__label">{{ t('proofing_gallery', 'Download') }}</span>
					</IonButton>
					<PublicAppearanceMenu ref="appearanceMenu"
						v-model="appearance"
						headless
						:configured-theme="configuredTheme"
						:effective-theme="effectiveTheme" />
					<IonButton ref="moreButton"
						class="gallery-app-header__more"
						:aria-label="t('proofing_gallery', 'More options')"
						@click="emit('more', $event)">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="ellipsisHorizontal" />
					</IonButton>
				</IonButtons>
			</IonToolbar>

			<IonToolbar v-if="pageCount > 1" class="gallery-app-header__pager">
				<IonButtons slot="start">
					<IonButton :disabled="page <= 1" :aria-label="t('proofing_gallery', 'Previous page')" @click="emit('navigate', page - 1)">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="chevronBackOutline" />
					</IonButton>
				</IonButtons>
				<IonTitle>
					<IonButton fill="clear" @click="emit('pages')">
						{{ t('proofing_gallery', 'Page {page} of {pages}', { page, pages: pageCount }) }}
					</IonButton>
				</IonTitle>
				<IonButtons slot="end">
					<IonButton :disabled="page >= pageCount" :aria-label="t('proofing_gallery', 'Next page')" @click="emit('navigate', page + 1)">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="chevronForwardOutline" />
					</IonButton>
				</IonButtons>
			</IonToolbar>
		</template>
	</IonHeader>
</template>

<style scoped src="./styles/PublicGalleryHeader.css"></style>
