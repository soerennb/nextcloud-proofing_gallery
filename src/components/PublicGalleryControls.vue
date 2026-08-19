<script setup lang="ts">
import {
	mdiChevronDown,
	mdiChevronLeft,
	mdiChevronRight,
	mdiChevronUp,
	mdiClose,
	mdiDownloadOutline,
	mdiFolderMultipleImage,
	mdiImageMultipleOutline,
	mdiMagnify,
	mdiShareVariantOutline,
	mdiSortAscending,
	mdiTuneVariant,
} from '@mdi/js'
import { n, t } from '@nextcloud/l10n'
import NcIconSvgWrapper from '@nextcloud/vue/components/NcIconSvgWrapper'
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'

type Panel = 'search' | 'view' | 'pages' | 'download' | null
type Layout = 'grid' | 'masonry' | 'list' | 'story'

const props = withDefaults(defineProps<{
	total: number
	page: number
	pageCount: number
	mobile: boolean
	panel: Panel
	barHidden: boolean
	activeFilterCount: number
	canFolderGroup: boolean
	hasStory: boolean
	downloadScope: 'none' | 'individual' | 'selection' | 'all'
	selectedCount: number
	contactSheet: boolean
	hideChrome?: boolean
	hidePager?: boolean
}>(), { hideChrome: false, hidePager: false })

const search = defineModel<string>('search', { required: true })
const sortBy = defineModel<'name' | 'modified' | 'size'>('sortBy', { required: true })
const sortDirection = defineModel<'asc' | 'desc'>('sortDirection', { required: true })
const groupBy = defineModel<'none' | 'type' | 'folder'>('groupBy', { required: true })
const layout = defineModel<Layout>('layout', { required: true })

const emit = defineEmits<{
	apply: []
	search: []
	share: []
	navigate: [page: number]
	'update:panel': [panel: Panel]
	'toggle-bar': []
	'select-downloads': []
	'download-selection': []
	'contact-sheet': []
}>()

const searchInput = useTemplateRef<HTMLInputElement>('searchInput')
const canDownloadSelection = computed(() => ['selection', 'all'].includes(props.downloadScope))
const jumpPage = ref(props.page)
const pageNumbers = computed(() => {
	if (props.pageCount <= 7) return Array.from({ length: props.pageCount }, (_, index) => index + 1)
	const values = new Set([1, props.pageCount, props.page - 1, props.page, props.page + 1])
	return [...values].filter(value => value >= 1 && value <= props.pageCount).sort((left, right) => left - right)
})

watch(() => props.panel, async panel => {
	if (panel !== 'search') return
	await nextTick()
	searchInput.value?.focus()
})
watch(() => props.page, page => { jumpPage.value = page })

function setPanel(panel: Exclude<Panel, null>) {
	emit('update:panel', props.panel === panel ? null : panel)
}

function navigateToInputPage() {
	emit('navigate', Math.max(1, Math.min(props.pageCount, Math.round(jumpPage.value))))
}
</script>

<template>
	<div v-if="!hideChrome && !mobile"
		class="gallery-commandbar"
		role="group"
		:aria-label="t('proofing_gallery', 'Gallery tools')">
		<label class="gallery-commandbar__search">
			<NcIconSvgWrapper :path="mdiMagnify" :size="20" aria-hidden="true" />
			<span class="visually-hidden">{{ t('proofing_gallery', 'Filter by filename') }}</span>
			<input v-model="search"
				name="gallerySearch"
				type="search"
				:placeholder="t('proofing_gallery', 'Search photos')"
				@input="emit('search')">
		</label>
		<label><span>{{ t('proofing_gallery', 'Sort') }}</span><select v-model="sortBy" name="gallerySort" @change="emit('apply')"><option value="name">{{ t('proofing_gallery', 'Filename') }}</option><option value="modified">{{ t('proofing_gallery', 'Last changed') }}</option><option value="size">{{ t('proofing_gallery', 'File size') }}</option></select></label>
		<button type="button" :aria-label="t('proofing_gallery', 'Reverse order')" @click="sortDirection = sortDirection === 'asc' ? 'desc' : 'asc'; emit('apply')">
			<NcIconSvgWrapper :path="mdiSortAscending" :size="20" :class="{ 'icon-reversed': sortDirection === 'desc' }" />
		</button>
		<label><span>{{ t('proofing_gallery', 'Group') }}</span><select v-model="groupBy" name="galleryGroup" @change="emit('apply')"><option value="none">{{ t('proofing_gallery', 'None') }}</option><option value="type">{{ t('proofing_gallery', 'File type') }}</option><option v-if="canFolderGroup" value="folder">{{ t('proofing_gallery', 'Folder') }}</option></select></label>
		<label><span>{{ t('proofing_gallery', 'View') }}</span><select v-model="layout" name="galleryLayout" @change="emit('apply')"><option value="grid">{{ t('proofing_gallery', 'Grid') }}</option><option value="masonry">{{ t('proofing_gallery', 'Masonry') }}</option><option value="list">{{ t('proofing_gallery', 'List') }}</option><option v-if="hasStory" value="story">{{ t('proofing_gallery', 'Story') }}</option></select></label>
		<button class="gallery-commandbar__share" type="button" @click="emit('share')">
			<NcIconSvgWrapper :path="mdiShareVariantOutline" :size="20" /><span>{{ t('proofing_gallery', 'Share') }}</span>
		</button>
	</div>

	<nav v-if="!hidePager && pageCount > 1" class="gallery-pagination" :aria-label="t('proofing_gallery', 'Gallery pages')">
		<button type="button"
			:disabled="page <= 1"
			:aria-label="t('proofing_gallery', 'Previous page')"
			@click="emit('navigate', page - 1)">
			<NcIconSvgWrapper :path="mdiChevronLeft" :size="20" /><span>{{ t('proofing_gallery', 'Previous') }}</span>
		</button>
		<div v-if="!mobile" class="gallery-pagination__numbers">
			<template v-for="(value, index) in pageNumbers" :key="value">
				<span v-if="index > 0 && value - pageNumbers[index - 1] > 1" aria-hidden="true">…</span>
				<button type="button" :aria-current="value === page ? 'page' : undefined" @click="emit('navigate', value)">
					{{ value }}
				</button>
			</template>
		</div>
		<button v-else
			type="button"
			class="gallery-pagination__current"
			@click="setPanel('pages')">
			{{ t('proofing_gallery', 'Page {page} of {pages}', { page, pages: pageCount }) }}
		</button>
		<button type="button"
			:disabled="page >= pageCount"
			:aria-label="t('proofing_gallery', 'Next page')"
			@click="emit('navigate', page + 1)">
			<span>{{ t('proofing_gallery', 'Next') }}</span><NcIconSvgWrapper :path="mdiChevronRight" :size="20" />
		</button>
	</nav>

	<template v-if="!hideChrome && mobile">
		<button class="gallery-mobile-bar__handle"
			:class="{ 'gallery-mobile-bar__handle--raised': !barHidden }"
			type="button"
			:aria-label="barHidden ? t('proofing_gallery', 'Show gallery controls') : t('proofing_gallery', 'Hide gallery controls')"
			@click="emit('toggle-bar')">
			<NcIconSvgWrapper :path="barHidden ? mdiChevronUp : mdiChevronDown" :size="20" />
		</button>
		<nav class="gallery-mobile-bar" :class="{ 'gallery-mobile-bar--hidden': barHidden }" :aria-label="t('proofing_gallery', 'Gallery navigation')">
			<button type="button" @click="setPanel('pages')">
				<NcIconSvgWrapper :path="mdiImageMultipleOutline" :size="21" /><span>{{ pageCount > 1 ? `${page}/${pageCount}` : t('proofing_gallery', 'Photos') }}</span>
			</button>
			<button type="button" @click="setPanel('search')">
				<NcIconSvgWrapper :path="mdiMagnify" :size="21" /><span>{{ t('proofing_gallery', 'Search') }}</span>
			</button>
			<button type="button" @click="setPanel('view')">
				<NcIconSvgWrapper :path="mdiTuneVariant" :size="21" /><span>{{ t('proofing_gallery', 'View') }}<b v-if="activeFilterCount">{{ activeFilterCount }}</b></span>
			</button>
			<button v-if="downloadScope !== 'none'" type="button" @click="setPanel('download')">
				<NcIconSvgWrapper :path="mdiDownloadOutline" :size="21" /><span>{{ t('proofing_gallery', 'Download') }}</span>
			</button>
			<button type="button" @click="emit('share')">
				<NcIconSvgWrapper :path="mdiShareVariantOutline" :size="21" /><span>{{ t('proofing_gallery', 'Share') }}</span>
			</button>
		</nav>

		<div v-if="panel"
			class="gallery-sheet-backdrop"
			role="presentation"
			@click.self="emit('update:panel', null)">
			<section class="gallery-sheet"
				role="dialog"
				aria-modal="true"
				:aria-label="panel === 'search' ? t('proofing_gallery', 'Search photos') : panel === 'view' ? t('proofing_gallery', 'View options') : panel === 'pages' ? t('proofing_gallery', 'Choose page') : t('proofing_gallery', 'Download')">
				<header>
					<span class="gallery-sheet__handle" aria-hidden="true" /><strong>{{ panel === 'search' ? t('proofing_gallery', 'Search photos') : panel === 'view' ? t('proofing_gallery', 'View options') : panel === 'pages' ? t('proofing_gallery', 'Choose page') : t('proofing_gallery', 'Download') }}</strong><button type="button" :aria-label="t('proofing_gallery', 'Close')" @click="emit('update:panel', null)">
						<NcIconSvgWrapper :path="mdiClose" :size="22" />
					</button>
				</header>
				<div v-if="panel === 'search'" class="gallery-sheet__search">
					<label><span>{{ t('proofing_gallery', 'Filename') }}</span><input ref="searchInput"
						v-model="search"
						name="gallerySearchMobile"
						type="search"
						:placeholder="t('proofing_gallery', 'Search photos')"
						@input="emit('search')"></label>
				</div>
				<div v-else-if="panel === 'view'" class="gallery-sheet__fields">
					<label><span>{{ t('proofing_gallery', 'Sort') }}</span><select v-model="sortBy" name="gallerySortMobile" @change="emit('apply')"><option value="name">{{ t('proofing_gallery', 'Filename') }}</option><option value="modified">{{ t('proofing_gallery', 'Last changed') }}</option><option value="size">{{ t('proofing_gallery', 'File size') }}</option></select></label>
					<button type="button" @click="sortDirection = sortDirection === 'asc' ? 'desc' : 'asc'; emit('apply')">
						<NcIconSvgWrapper :path="mdiSortAscending" :size="20" :class="{ 'icon-reversed': sortDirection === 'desc' }" />{{ t('proofing_gallery', 'Reverse order') }}
					</button>
					<label><span>{{ t('proofing_gallery', 'Group') }}</span><select v-model="groupBy" name="galleryGroupMobile" @change="emit('apply')"><option value="none">{{ t('proofing_gallery', 'None') }}</option><option value="type">{{ t('proofing_gallery', 'File type') }}</option><option v-if="canFolderGroup" value="folder">{{ t('proofing_gallery', 'Folder') }}</option></select></label>
					<label><span>{{ t('proofing_gallery', 'View') }}</span><select v-model="layout" name="galleryLayoutMobile" @change="emit('apply')"><option value="grid">{{ t('proofing_gallery', 'Grid') }}</option><option value="masonry">{{ t('proofing_gallery', 'Masonry') }}</option><option value="list">{{ t('proofing_gallery', 'List') }}</option><option v-if="hasStory" value="story">{{ t('proofing_gallery', 'Story') }}</option></select></label>
				</div>
				<div v-else-if="panel === 'pages'" class="gallery-sheet__pages">
					<p>{{ n('proofing_gallery', '%n photo', '%n photos', total) }}</p>
					<button v-for="value in pageNumbers"
						:key="value"
						type="button"
						:aria-current="value === page ? 'page' : undefined"
						@click="emit('navigate', value)">
						{{ t('proofing_gallery', 'Page {page}', { page: value }) }}
					</button>
					<form @submit.prevent="navigateToInputPage">
						<label><span>{{ t('proofing_gallery', 'Go to page') }}</span><input v-model.number="jumpPage"
							type="number"
							inputmode="numeric"
							min="1"
							:max="pageCount"></label><button type="submit">
								{{ t('proofing_gallery', 'Go') }}
							</button>
					</form>
				</div>
				<div v-else class="gallery-sheet__downloads">
					<button v-if="canDownloadSelection && selectedCount === 0" type="button" @click="emit('select-downloads')">
						<NcIconSvgWrapper :path="mdiImageMultipleOutline" :size="21" /><span><strong>{{ t('proofing_gallery', 'Choose photos') }}</strong><small>{{ t('proofing_gallery', 'Select photos across pages, then download them together.') }}</small></span>
					</button>
					<button v-if="canDownloadSelection && selectedCount > 0" type="button" @click="emit('download-selection')">
						<NcIconSvgWrapper :path="mdiDownloadOutline" :size="21" /><span><strong>{{ n('proofing_gallery', 'Download %n selected photo', 'Download %n selected photos', selectedCount) }}</strong><small>{{ t('proofing_gallery', 'ZIP archive') }}</small></span>
					</button>
					<button v-if="contactSheet && selectedCount > 0" type="button" @click="emit('contact-sheet')">
						<NcIconSvgWrapper :path="mdiFolderMultipleImage" :size="21" /><span><strong>{{ t('proofing_gallery', 'Create contact sheet') }}</strong><small>{{ t('proofing_gallery', 'Printable PDF') }}</small></span>
					</button>
				</div>
			</section>
		</div>
	</template>
</template>

<style scoped src="./styles/PublicGalleryControls.css"></style>
