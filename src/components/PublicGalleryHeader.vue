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
import { n, t } from '@nextcloud/l10n'
import {
	chatbubblesOutline,
	chevronBackOutline,
	chevronForwardOutline,
	closeOutline,
	downloadOutline,
	ellipsisHorizontal,
	gitCompareOutline,
	searchOutline,
	shareOutline,
} from 'ionicons/icons'
import type { PublicAppearancePreference, PublicEffectiveTheme } from '../composables/usePublicAppearance.ts'
import type { GalleryTitleMode } from '../domain/galleryTitlePresentation.ts'
import PublicAppearanceMenu from './PublicAppearanceMenu.vue'

defineProps<{
	title: string
	titleMode: GalleryTitleMode
	studioName: string
	page: number
	pageCount: number
	searching: boolean
	selectionMode: boolean
	selectedCount: number
	canDownload: boolean
	canShare?: boolean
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
	share: []
	download: []
	compare: []
	more: []
	navigate: [page: number]
	pages: []
	collaboration: []
	'cancel-selection': []
}>()
</script>

<template>
	<IonHeader class="gallery-app-header" translucent>
		<IonToolbar v-if="selectionMode" class="gallery-app-header__selection">
			<IonButtons slot="start">
				<IonButton :aria-label="t('proofing_gallery', 'Cancel selection')" @click="emit('cancel-selection')">
					<IonIcon slot="icon-only" aria-hidden="true" :icon="closeOutline" />
				</IonButton>
			</IonButtons>
			<IonTitle>{{ n('proofing_gallery', '%n selected', '%n selected', selectedCount) }}</IonTitle>
			<IonButtons slot="end">
				<IonButton v-if="canCompare" :aria-label="t('proofing_gallery', 'Compare')" @click="emit('compare')">
					<IonIcon slot="icon-only" aria-hidden="true" :icon="gitCompareOutline" />
				</IonButton>
				<IonButton v-if="canDownload"
					:aria-label="t('proofing_gallery', 'Download')"
					:disabled="selectedCount === 0"
					@click="emit('download')">
					<IonIcon slot="icon-only" aria-hidden="true" :icon="downloadOutline" />
				</IonButton>
				<IonButton :aria-label="t('proofing_gallery', 'More options')" @click="emit('more')">
					<IonIcon slot="icon-only" aria-hidden="true" :icon="ellipsisHorizontal" />
				</IonButton>
			</IonButtons>
		</IonToolbar>

		<template v-else>
			<IonToolbar v-if="searching" class="gallery-app-header__search">
				<IonSearchbar v-model="search"
					:placeholder="searchTarget === 'albums' ? t('proofing_gallery', 'Search albums') : t('proofing_gallery', 'Search photos')"
					show-cancel-button="always"
					@ion-input="emit('search')"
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
					<IonButton v-if="canSearch !== false" :aria-label="searchTarget === 'albums' ? t('proofing_gallery', 'Search albums') : t('proofing_gallery', 'Search photos')" @click="emit('toggle-search')">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="searchOutline" />
					</IonButton>
					<IonButton v-if="canDownload"
						class="gallery-app-header__secondary-action"
						:aria-label="t('proofing_gallery', 'Download')"
						@click="emit('download')">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="downloadOutline" />
					</IonButton>
					<IonButton v-if="canShare !== false" :aria-label="t('proofing_gallery', 'Share')" @click="emit('share')">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="shareOutline" />
					</IonButton>
					<PublicAppearanceMenu v-model="appearance" :configured-theme="configuredTheme" :effective-theme="effectiveTheme" />
					<IonButton v-if="collaboration"
						class="gallery-app-header__secondary-action"
						:aria-label="t('proofing_gallery', 'Review details')"
						@click="emit('collaboration')">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="chatbubblesOutline" />
					</IonButton>
					<IonButton :aria-label="t('proofing_gallery', 'More options')" @click="emit('more')">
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
