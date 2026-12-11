<script setup lang="ts">
import { n, t } from '../l10n.ts'
import { defineAsyncComponent, reactive } from 'vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'

import { groupLabel } from '../domain/publicGalleryMedia.ts'
import type { CollaborationState, MediaItem } from '../publicTypes.ts'
import ProgressiveImage from './ProgressiveImage.vue'
import VirtualMediaGrid from './VirtualMediaGrid.vue'
import CommentBadge from './CommentBadge.vue'
import { commentBadgeLabel } from '../domain/commentBadges.ts'
import type { CommentBadges } from '../domain/commentBadges.ts'

const PublicMediaListDetails = defineAsyncComponent(() => import('./PublicMediaListDetails.vue'))

const props = defineProps<{
	items: MediaItem[]
	layout: 'grid' | 'masonry' | 'list'
	minItemWidth: number
	targetRowHeight: number
	gap: number
	dimensions: Record<number, { width: number; height: number }>
	scrollElement: HTMLElement | null
	trackVisible: boolean
	continuous: boolean
	leadPhotoId?: number
	showFilenames: boolean
	grouped: boolean
	likes?: CollaborationState['likes']
	commentBadges?: CommentBadges
	selectedIds: number[]
	selecting: boolean
	previewUrl: (item: MediaItem) => string
}>()

// Videos show a poster when Nextcloud can render one (Movie preview provider); otherwise the play badge stands alone.
const missingPosters = reactive(new Set<number>())
const emit = defineEmits<{
	open: [item: MediaItem, event: MouseEvent]
	select: [item: MediaItem]
	dimensions: [item: MediaItem, event: Event]
	'visible-items': [items: MediaItem[]]
}>()

function mediaAccessibleName(item: MediaItem): string {
	const action = item.folder
		? t('proofing_gallery', 'Open folder {name}', { name: item.name })
		: t('proofing_gallery', 'Open {name}', { name: item.name })
	const count = props.likes?.[item.id]?.count ?? 0
	const likes = count ? `${action}. ${n('proofing_gallery', '%n like', '%n likes', count)}` : action
	const comments = props.commentBadges?.[item.id]
	return comments?.count ? `${likes}. ${commentBadgeLabel(comments, item.folder)}` : likes
}

function startsGroup(item: MediaItem, index: number): boolean {
	return props.grouped && (index === 0 || props.items[index - 1]?.group !== item.group)
}
</script>

<template>
	<VirtualMediaGrid
		class="media-grid"
		:class="`media-grid--${layout}`"
		:items="items"
		:mode="layout"
		:min-item-width="minItemWidth"
		:target-row-height="targetRowHeight"
		photographic
		:gap="gap"
		:item-dimensions="dimensions"
		:scroll-element="scrollElement"
		:track-visible="trackVisible"
		:aria-label="t('proofing_gallery', 'Gallery files')"
		@visible-items="emit('visible-items', $event)">
		<template #default="{ item, index }">
			<article
				class="media-tile"
				:class="{ 'media-tile--folder': item.folder, 'media-tile--selected': selectedIds.includes(item.id), 'media-tile--lead': item.id === leadPhotoId, 'media-tile--comments': (commentBadges?.[item.id]?.count ?? 0) > 0 }">
				<span v-if="startsGroup(item, index)" class="media-tile__group">{{ groupLabel(item.group) }}</span>
				<button
					class="media-tile__open"
					type="button"
					:aria-label="mediaAccessibleName(item)"
					@click="emit('open', item, $event)">
					<ProgressiveImage
						v-if="item.mimeType.startsWith('image/')"
						:src="previewUrl(item)"
						class="media-tile__image"
						direct
						:instant="continuous"
						fetch-priority="low"
						:priority="item.id === leadPhotoId"
						@load="emit('dimensions', item, $event)" />
					<span v-else-if="item.folder" class="media-tile__folder" aria-hidden="true" />
					<template v-else>
						<ProgressiveImage v-if="item.mimeType.startsWith('video/') && !missingPosters.has(item.id)"
							:src="previewUrl(item)"
							class="media-tile__image"
							direct
							fetch-priority="low"
							@error="missingPosters.add(item.id)" />
						<span class="media-tile__video" :class="{ 'media-tile__video--poster': !missingPosters.has(item.id) }" aria-hidden="true">▶</span>
					</template>
					<span v-if="layout === 'list'" class="media-tile__details" aria-hidden="true">
						<strong v-if="item.folder || showFilenames">{{ item.name }}</strong>
						<span><PublicMediaListDetails :item="item" :dimensions="dimensions" /></span>
					</span>
					<span v-else-if="item.folder || showFilenames" class="media-tile__name" aria-hidden="true">
						{{ item.name }}
					</span>
					<span
						v-if="!item.folder && likes?.[item.id]?.count"
						class="media-tile__likes"
						aria-hidden="true">
						♥ {{ likes[item.id].count }}
					</span>
					<CommentBadge :summary="commentBadges?.[item.id]" :folder="item.folder" />
				</button>
				<button
					v-if="selecting && !item.folder"
					class="media-tile__select"
					:class="{ 'media-tile__select--active': selectedIds.includes(item.id) }"
					type="button"
					:aria-checked="selectedIds.includes(item.id)"
					role="checkbox"
					:aria-label="t('proofing_gallery', 'Select {name}', { name: item.name })"
					@click="emit('select', item)">
					<CheckIcon v-if="selectedIds.includes(item.id)" :size="18" aria-hidden="true" />
				</button>
			</article>
		</template>
	</VirtualMediaGrid>
</template>

<style scoped src="./styles/PublicPhotoGrid.css"></style>
