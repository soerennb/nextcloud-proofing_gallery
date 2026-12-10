<script setup lang="ts">
/* eslint-disable vue/no-deprecated-slot-attribute -- Ionic Vue maps Web Component slots through the slot attribute. */
import { n, t } from '@nextcloud/l10n'
import {
	IonButton,
	IonButtons,
	IonIcon,
	IonInput,
	IonItem,
	IonLabel,
	IonList,
	IonModal,
	IonSearchbar,
	IonSegment,
	IonSegmentButton,
	IonSelect,
	IonSelectOption,
	IonTextarea,
	IonToolbar,
} from '@ionic/vue'
import {
	checkmarkCircleOutline,
	closeOutline,
	downloadOutline,
	eyeOutline,
	gitCompareOutline,
	gridOutline,
	imagesOutline,
	moonOutline,
	optionsOutline,
	printOutline,
	sendOutline,
	shareOutline,
	sunnyOutline,
	swapVerticalOutline,
} from 'ionicons/icons'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'

import { mediaSortOptions, sortDirectionLabel } from '../domain/mediaSorting.ts'
import PublicActionMenu from './PublicActionMenu.vue'
import type { MediaSortBy } from '../domain/mediaSorting.ts'

type Panel = 'menu' | 'search' | 'view' | 'pages' | 'download' | 'selection' | null
type Layout = 'grid' | 'masonry' | 'list' | 'story'

const props = withDefaults(defineProps<{
	total: number
	page: number
	pageCount: number
	mobile: boolean
	panel: Panel
	canFolderGroup: boolean
	collection?: boolean
	sortOverride?: boolean
	hasStory: boolean
	downloadScope: 'none' | 'individual' | 'selection' | 'all'
	selectedCount: number
	/** Small previews of the first chosen photos, so the client sees what goes out before sending. */
	selectionPreviews?: string[]
	contactSheet: boolean
	canSelect: boolean
	canCompare: boolean
	canSaveSelection: boolean
	savingSelection: boolean
	albumRoot: boolean
	theme: 'auto' | 'light' | 'dark'
	canShare?: boolean
	menuEvent?: Event | null
	hideChrome?: boolean
}>(), { hideChrome: false, menuEvent: null, selectionPreviews: () => [] })

const search = defineModel<string>('search', { required: true })
const sortBy = defineModel<MediaSortBy>('sortBy', { required: true })
const sortDirection = defineModel<'asc' | 'desc'>('sortDirection', { required: true })
const groupBy = defineModel<'none' | 'type' | 'folder'>('groupBy', { required: true })
const layout = defineModel<Layout>('layout', { required: true })
const selectionName = defineModel<string>('selectionName', { required: true })
const selectionMessage = defineModel<string>('selectionMessage', { required: true })
const downloadPreset = defineModel<'original' | 'web-2048' | 'web-1600'>('downloadPreset', { required: true })
const downloadWatermark = defineModel<boolean>('downloadWatermark', { required: true })

const emit = defineEmits<{
	apply: []
	'sort-change': []
	'reset-sort': []
	search: []
	navigate: [page: number]
	'update:panel': [panel: Panel]
	'select-downloads': []
	'download-gallery': []
	'download-selection': []
	'contact-sheet': []
	'start-selection': []
	'compare-selection': []
	'save-selection': []
	share: []
	appearance: []
}>()

const searchInput = useTemplateRef<InstanceType<typeof IonSearchbar>>('searchInput')
const canDownloadSelection = computed(() => ['selection', 'all'].includes(props.downloadScope))
const actionSheetClass = computed(() => ['proofing-public-overlay', 'gallery-action-sheet', `proofing-action-sheet--${props.theme}`])
const publicPopoverOptions = { cssClass: 'proofing-public-overlay public-select-popover' }
const jumpPage = ref(props.page)
const pageNumbers = computed(() => {
	if (props.pageCount <= 7) return Array.from({ length: props.pageCount }, (_, index) => index + 1)
	const values = new Set([1, props.pageCount, props.page - 1, props.page, props.page + 1])
	return [...values].filter(value => value >= 1 && value <= props.pageCount).sort((left, right) => left - right)
})
const menuButtons = computed(() => props.selectedCount > 0
	? [
			...(canDownloadSelection.value ? [{ text: t('proofing_gallery', 'Download ZIP'), icon: downloadOutline, handler: () => emit('download-selection') }] : []),
			...(props.contactSheet ? [{ text: t('proofing_gallery', 'Print contact sheet'), icon: printOutline, handler: () => emit('contact-sheet') }] : []),
			...(props.canCompare ? [{ text: t('proofing_gallery', 'Compare'), icon: gitCompareOutline, handler: () => emit('compare-selection') }] : []),
			...(props.canSaveSelection ? [{ text: t('proofing_gallery', 'Send selection'), icon: sendOutline, handler: () => emit('update:panel', 'selection') }] : []),
			{ text: t('proofing_gallery', 'Cancel'), role: 'cancel' },
		]
	: [
			...(props.canSelect ? [{ text: t('proofing_gallery', 'Select photos'), icon: checkmarkCircleOutline, handler: () => emit('start-selection') }] : []),
			...(!props.albumRoot ? [{ text: t('proofing_gallery', 'Display'), icon: eyeOutline, handler: () => emit('update:panel', 'view') }] : []),
			...(props.downloadScope === 'all' ? [{ text: t('proofing_gallery', 'Download entire gallery'), icon: downloadOutline, handler: () => emit('download-gallery') }] : []),
			...(props.downloadScope !== 'none' ? [{ text: props.downloadScope === 'all' ? t('proofing_gallery', 'More download options') : t('proofing_gallery', 'Download'), icon: optionsOutline, handler: () => emit('update:panel', 'download') }] : []),
			...(props.canShare ? [{ text: t('proofing_gallery', 'Share gallery'), icon: shareOutline, handler: () => emit('share') }] : []),
			{ text: t('proofing_gallery', 'Appearance'), icon: props.theme === 'dark' ? moonOutline : sunnyOutline, handler: () => emit('appearance') },
			{ text: t('proofing_gallery', 'Cancel'), role: 'cancel' },
		])

watch(() => props.panel, async panel => {
	if (panel !== 'search') return
	await nextTick()
	const searchbar = searchInput.value?.$el as HTMLElement & { setFocus?: () => Promise<void> }
	await searchbar?.setFocus?.()
})
watch(() => props.page, page => { jumpPage.value = page })

function navigateToInputPage() {
	emit('navigate', Math.max(1, Math.min(props.pageCount, Math.round(jumpPage.value))))
}

// Ionic copies aria-label (not aria-labelledby) into the dialog inside its shadow root, and only when the
// modal is created; the sheet is therefore keyed by its last panel, which also keeps the title during dismissal.
const sheetPanel = ref(props.panel)
watch(() => props.panel, panel => { if (panel && panel !== 'menu') sheetPanel.value = panel })
const sheetTitle = computed(() => ({
	search: t('proofing_gallery', 'Search photos'),
	view: t('proofing_gallery', 'Display'),
	pages: t('proofing_gallery', 'Choose page'),
	selection: t('proofing_gallery', 'Send selection'),
})[sheetPanel.value as 'search' | 'view' | 'pages' | 'selection'] ?? t('proofing_gallery', 'Download'))

function dismissMenu() {
	if (props.panel === 'menu') emit('update:panel', null)
}
</script>

<template>
	<PublicActionMenu v-if="!hideChrome"
		:open="panel === 'menu'"
		:event="menuEvent"
		:sheet="mobile"
		:css-class="actionSheetClass"
		:header="t('proofing_gallery', 'Gallery options')"
		:buttons="menuButtons"
		@dismiss="dismissMenu" />
	<IonModal v-if="!hideChrome && panel !== 'menu'"
		:key="sheetPanel ?? 'none'"
		:is-open="panel !== null"
		class="gallery-sheet proofing-public-overlay"
		:aria-label="sheetTitle"
		:initial-breakpoint="mobile ? 0.72 : undefined"
		:breakpoints="mobile ? [0, 0.42, 0.72, 1] : undefined"
		:handle="mobile"
		handle-behavior="cycle"
		@did-dismiss="emit('update:panel', null)">
		<div class="gallery-sheet__content">
			<IonToolbar>
				<strong id="gallery-sheet-title">{{ sheetTitle }}</strong>
				<IonButtons slot="end">
					<IonButton :aria-label="t('proofing_gallery', 'Close')" @click="emit('update:panel', null)">
						<IonIcon slot="icon-only" aria-hidden="true" :icon="closeOutline" />
					</IonButton>
				</IonButtons>
			</IonToolbar>

			<div v-if="panel === 'search'" class="gallery-sheet__section">
				<IonSearchbar ref="searchInput"
					v-model="search"
					:placeholder="t('proofing_gallery', 'Search photos')"
					@ion-input="emit('search')" />
			</div>

			<div v-else-if="panel === 'view'" class="gallery-sheet__section gallery-sheet__display">
				<IonLabel>{{ t('proofing_gallery', 'Layout') }}</IonLabel>
				<IonSegment v-model="layout">
					<IonSegmentButton value="grid">
						<IonIcon :icon="gridOutline" /><IonLabel>{{ t('proofing_gallery', 'Grid') }}</IonLabel>
					</IonSegmentButton>
					<IonSegmentButton value="masonry">
						<IonIcon :icon="imagesOutline" /><IonLabel>{{ t('proofing_gallery', 'Masonry') }}</IonLabel>
					</IonSegmentButton>
					<IonSegmentButton value="list">
						<IonIcon :icon="optionsOutline" /><IonLabel>{{ t('proofing_gallery', 'List') }}</IonLabel>
					</IonSegmentButton>
					<IonSegmentButton v-if="hasStory" value="story">
						<IonLabel>{{ t('proofing_gallery', 'Story') }}</IonLabel>
					</IonSegmentButton>
				</IonSegment>
				<IonList inset>
					<IonItem>
						<IonSelect v-model="sortBy"
							:label="t('proofing_gallery', 'Sort')"
							label-placement="stacked"
							interface="popover"
							:interface-options="publicPopoverOptions"
							@ion-change="emit('sort-change')">
							<IonSelectOption v-for="option in mediaSortOptions(collection)" :key="option.value" :value="option.value">
								{{ option.label }}
							</IonSelectOption>
						</IonSelect>
					</IonItem>
					<IonItem v-if="sortBy !== 'collection'" button @click="sortDirection = sortDirection === 'asc' ? 'desc' : 'asc'; emit('sort-change')">
						<IonIcon slot="start" aria-hidden="true" :icon="swapVerticalOutline" /><IonLabel>{{ sortDirectionLabel(sortBy, sortDirection) }}</IonLabel>
					</IonItem>
					<IonItem>
						<IonSelect v-model="groupBy"
							:label="t('proofing_gallery', 'Group')"
							label-placement="stacked"
							interface="popover"
							:interface-options="publicPopoverOptions"
							@ion-change="emit('apply')">
							<IonSelectOption value="none">
								{{ t('proofing_gallery', 'None') }}
							</IonSelectOption><IonSelectOption value="type">
								{{ t('proofing_gallery', 'File type') }}
							</IonSelectOption><IonSelectOption v-if="canFolderGroup" value="folder">
								{{ t('proofing_gallery', 'Folder') }}
							</IonSelectOption>
						</IonSelect>
					</IonItem>
					<IonItem v-if="sortOverride" button @click="emit('reset-sort')">
						<IonLabel>{{ t('proofing_gallery', 'Use gallery default') }}</IonLabel>
					</IonItem>
				</IonList>
				<p v-if="sortBy === 'capturedAt'">
					{{ t('proofing_gallery', 'Photos without a capture date appear last in either direction.') }}
				</p>
			</div>

			<div v-else-if="panel === 'pages'" class="gallery-sheet__section gallery-sheet__pages">
				<p>{{ n('proofing_gallery', '%n photo', '%n photos', total) }}</p>
				<div>
					<IonButton v-for="value in pageNumbers"
						:key="value"
						:fill="value === page ? 'solid' : 'outline'"
						@click="emit('navigate', value)">
						{{ value }}
					</IonButton>
				</div>
				<form @submit.prevent="navigateToInputPage">
					<IonInput v-model.number="jumpPage"
						type="number"
						inputmode="numeric"
						:label="t('proofing_gallery', 'Go to page')"
						label-placement="stacked"
						:min="1"
						:max="pageCount" /><IonButton type="submit">
							{{ t('proofing_gallery', 'Go') }}
						</IonButton>
				</form>
			</div>

			<form v-else-if="panel === 'selection'" class="gallery-sheet__section gallery-sheet__selection" @submit.prevent="emit('save-selection')">
				<ul v-if="selectionPreviews?.length" class="gallery-sheet__previews" :aria-label="t('proofing_gallery', 'Chosen photos')">
					<li v-for="url in selectionPreviews" :key="url">
						<img :src="url" alt="" loading="lazy">
					</li>
					<li v-if="selectedCount > selectionPreviews.length" class="gallery-sheet__previews-more">
						+{{ selectedCount - selectionPreviews.length }}
					</li>
				</ul>
				<p>{{ n('proofing_gallery', 'Your photographer receives %n photo and your message.', 'Your photographer receives %n photos and your message.', selectedCount) }}</p>
				<IonInput v-model="selectionName"
					class="gallery-sheet__field"
					:label="t('proofing_gallery', 'Selection name')"
					label-placement="stacked"
					fill="outline"
					required
					:maxlength="120" />
				<IonTextarea v-model="selectionMessage"
					class="gallery-sheet__field"
					:label="t('proofing_gallery', 'Message (optional)')"
					label-placement="stacked"
					fill="outline"
					:maxlength="2000"
					:rows="3"
					auto-grow />
				<IonButton expand="block"
					type="submit"
					class="gallery-sheet__submit"
					:disabled="savingSelection || !selectionName.trim()">
					{{ savingSelection ? t('proofing_gallery', 'Sending…') : n('proofing_gallery', 'Send %n photo', 'Send %n photos', selectedCount) }}
				</IonButton>
			</form>

			<IonList v-else inset class="gallery-sheet__downloads">
				<IonItem lines="full">
					<IonSelect v-model="downloadPreset"
						:label="t('proofing_gallery', 'File size')"
						label-placement="stacked"
						interface="popover"
						:interface-options="publicPopoverOptions">
						<IonSelectOption value="original">
							{{ t('proofing_gallery', 'Original file') }}
						</IonSelectOption>
						<IonSelectOption value="web-2048">
							{{ t('proofing_gallery', 'Web JPEG · 2048 px') }}
						</IonSelectOption>
						<IonSelectOption value="web-1600">
							{{ t('proofing_gallery', 'Web JPEG · 1600 px') }}
						</IonSelectOption>
					</IonSelect>
				</IonItem>
				<IonItem v-if="downloadPreset !== 'original'" lines="full">
					<label><input v-model="downloadWatermark" type="checkbox"> {{ t('proofing_gallery', 'Apply gallery watermark') }}</label>
				</IonItem>
				<IonItem v-if="downloadScope === 'all'" button @click="emit('download-gallery')">
					<IonIcon slot="start" aria-hidden="true" :icon="downloadOutline" /><IonLabel><strong>{{ t('proofing_gallery', 'Download entire gallery') }}</strong><p>{{ t('proofing_gallery', 'Original files in one ZIP archive') }}</p></IonLabel>
				</IonItem>
				<IonItem v-if="downloadScope === 'individual'" lines="none">
					<IonIcon slot="start" aria-hidden="true" :icon="imagesOutline" /><IonLabel><strong>{{ t('proofing_gallery', 'Open a photo to download it') }}</strong></IonLabel>
				</IonItem>
				<IonItem v-if="canDownloadSelection && selectedCount === 0" button @click="emit('select-downloads')">
					<IonIcon slot="start" aria-hidden="true" :icon="imagesOutline" /><IonLabel><strong>{{ t('proofing_gallery', 'Choose photos') }}</strong><p>{{ t('proofing_gallery', 'Choose the photos you want and download them together.') }}</p></IonLabel>
				</IonItem>
				<IonItem v-if="canDownloadSelection && selectedCount > 0" button @click="emit('download-selection')">
					<IonIcon slot="start" aria-hidden="true" :icon="downloadOutline" /><IonLabel><strong>{{ n('proofing_gallery', 'Download %n selected photo', 'Download %n selected photos', selectedCount) }}</strong><p>{{ t('proofing_gallery', 'ZIP archive') }}</p></IonLabel>
				</IonItem>
				<IonItem v-if="contactSheet && selectedCount > 0" button @click="emit('contact-sheet')">
					<IonIcon slot="start" aria-hidden="true" :icon="imagesOutline" /><IonLabel><strong>{{ t('proofing_gallery', 'Create contact sheet') }}</strong><p>{{ t('proofing_gallery', 'Printable PDF') }}</p></IonLabel>
				</IonItem>
			</IonList>
		</div>
	</IonModal>
</template>

<style scoped src="./styles/PublicGalleryControls.css"></style>
