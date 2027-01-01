<script setup lang="ts">
import type { MediaFeedbackCounts } from '../composables/useOwnerMediaFeedback.ts'
import { n, t } from '../l10n.ts'
import { ref, watch } from 'vue'

import { classifyCullingGesture } from '../domain/cullingGesture.ts'
import type { CullColor, CullPick, IndexedMediaItem, MediaCull } from '../types.ts'
import ChevronLeftIcon from 'vue-material-design-icons/ChevronLeft.vue'
import ChevronRightIcon from 'vue-material-design-icons/ChevronRight.vue'
import FlagIcon from 'vue-material-design-icons/Flag.vue'
import FlagRemoveIcon from 'vue-material-design-icons/FlagRemove.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import StarIcon from 'vue-material-design-icons/Star.vue'
import HeartIcon from 'vue-material-design-icons/Heart.vue'
import CommentIcon from 'vue-material-design-icons/CommentText.vue'
import CheckIcon from 'vue-material-design-icons/CheckCircle.vue'
import StarOutlineIcon from 'vue-material-design-icons/StarOutline.vue'
import StarOffOutlineIcon from 'vue-material-design-icons/StarOffOutline.vue'
import ProgressiveImage from './ProgressiveImage.vue'
import { formatDateTime } from '../domain/dateFormat.ts'
import { fetchOwnerComments } from '../services/galleryApi.ts'
import type { OwnerComment } from '../services/galleryApi.ts'

const props = defineProps<{
	saving: boolean
	item: IndexedMediaItem
	state: MediaCull
	index: number
	count: number
	previewUrl: string
	colors: Array<{ value: CullColor; label: string }>
	colorKeys?: Partial<Record<CullColor, string>>
	client?: MediaFeedbackCounts
	galleryId?: number
}>()
const emit = defineEmits<{
	navigate: [delta: number]
	mutate: [changes: Partial<Pick<MediaCull, 'rating' | 'color' | 'pick'>>]
	'toggle-chrome': []
}>()

let pointerStart: { x: number; y: number } | null = null

// The client's words for this photo, loaded only when the photographer asks for them.
const commentsOpen = ref(false)
const comments = ref<OwnerComment[] | null>(null)
const commentsFailed = ref(false)
let commentRequest = 0
watch(() => props.item.id, () => { commentsOpen.value = false; comments.value = null; commentsFailed.value = false })

async function toggleComments() {
	commentsOpen.value = !commentsOpen.value
	if (!commentsOpen.value || comments.value !== null || props.galleryId === undefined) return
	const request = ++commentRequest
	try {
		const page = await fetchOwnerComments(props.galleryId, null, props.item.id)
		if (request === commentRequest) comments.value = [...page.items].reverse()
	} catch {
		if (request === commentRequest) commentsFailed.value = true
	}
}

function onPointerStart(event: PointerEvent) {
	if (!event.isPrimary) return
	pointerStart = { x: event.clientX, y: event.clientY }
}

function onPointerEnd(event: PointerEvent) {
	if (!pointerStart || !event.isPrimary) return
	const gesture = classifyCullingGesture(event.clientX - pointerStart.x, event.clientY - pointerStart.y)
	pointerStart = null
	if (gesture === 'tap') emit('toggle-chrome')
	else if (gesture === 'next') emit('navigate', 1)
	else if (gesture === 'previous') emit('navigate', -1)
}

function togglePick(pick: Exclude<CullPick, 'none'>) {
	emit('mutate', { pick: props.state.pick === pick ? 'none' : pick })
}
</script>

<template>
	<section class="culling-loupe" :aria-label="t('proofing_gallery', 'Focused photo')">
		<div class="culling-loupe__image"
			@pointerdown="onPointerStart"
			@pointerup="onPointerEnd"
			@pointercancel="pointerStart = null">
			<ProgressiveImage v-if="item.mimeType.startsWith('image/')"
				:key="item.id"
				:src="previewUrl"
				:alt="item.name"
				priority />
			<div v-else class="culling-loupe__video">
				<PlayIcon :size="48" aria-hidden="true" />
				<span>{{ item.name }}</span>
			</div>
			<span v-if="state.pick !== 'none'" class="decision-badge" :class="`decision-badge--${state.pick}`"><FlagIcon :size="11" />{{ state.pick === 'pick' ? 'PICK' : 'REJECT' }}</span>
		</div>
		<aside class="culling-loupe__controls" :aria-label="t('proofing_gallery', 'Photo controls')">
			<div><strong>{{ item.name }}</strong><small v-if="item.relativePath && item.relativePath !== item.name">{{ item.relativePath }}</small></div>
			<div class="culling-navigation" role="group" :aria-label="t('proofing_gallery', 'Photo navigation')">
				<button type="button"
					:disabled="index <= 0"
					:aria-label="t('proofing_gallery', 'Previous photo')"
					:title="`${t('proofing_gallery', 'Previous photo')} (←)`"
					aria-keyshortcuts="ArrowLeft"
					@click="emit('navigate', -1)">
					<ChevronLeftIcon :size="20" />
				</button>
				<span class="culling-navigation__count">{{ index + 1 }} / {{ count }}</span>
				<button type="button"
					:disabled="index >= count - 1"
					:aria-label="t('proofing_gallery', 'Next photo')"
					:title="`${t('proofing_gallery', 'Next photo')} (→)`"
					aria-keyshortcuts="ArrowRight"
					@click="emit('navigate', 1)">
					<ChevronRightIcon :size="20" />
				</button>
			</div>
			<!-- What the client said about this photo, read-only beside the photographer's own controls. -->
			<p v-if="client && (client.likes || client.selections || client.comments)" class="culling-client">
				<strong>{{ t('proofing_gallery', 'Client') }}</strong>
				<span v-if="client.likes"><HeartIcon :size="14" aria-hidden="true" />{{ n('proofing_gallery', '%n like', '%n likes', client.likes) }}</span>
				<span v-if="client.selections"><CheckIcon :size="14" aria-hidden="true" />{{ n('proofing_gallery', 'In %n selection', 'In %n selections', client.selections) }}</span>
				<button v-if="client.comments && galleryId !== undefined"
					type="button"
					class="culling-client__comments"
					:aria-expanded="commentsOpen"
					aria-controls="culling-client-comments"
					@click="toggleComments">
					<CommentIcon :size="14" aria-hidden="true" />{{ n('proofing_gallery', '%n comment', '%n comments', client.comments) }}
				</button>
				<span v-else-if="client.comments"><CommentIcon :size="14" aria-hidden="true" />{{ n('proofing_gallery', '%n comment', '%n comments', client.comments) }}</span>
			</p>
			<div v-if="commentsOpen" id="culling-client-comments" class="culling-comments">
				<p v-if="commentsFailed" role="alert">
					{{ t('proofing_gallery', 'Comments could not be loaded.') }}
				</p>
				<p v-else-if="comments === null" role="status">
					{{ t('proofing_gallery', 'Loading comments') }}
				</p>
				<ol v-else>
					<li v-for="comment in comments" :key="comment.id">
						<span class="culling-comments__meta">{{ comment.author }} · {{ formatDateTime(comment.createdAt) }}<template v-if="comment.annotated"> · {{ t('proofing_gallery', 'Marked spot') }}</template></span>
						<span class="culling-comments__body">{{ comment.body }}</span>
					</li>
				</ol>
			</div>
			<div class="rating-buttons" role="group" :aria-label="t('proofing_gallery', 'Set rating')">
				<button type="button"
					:disabled="saving"
					:class="{ active: state.rating === 0 }"
					:aria-pressed="state.rating === 0"
					:aria-label="t('proofing_gallery', 'No stars')"
					:title="`${t('proofing_gallery', 'No stars')} (0)`"
					aria-keyshortcuts="0"
					@click="emit('mutate', { rating: 0 })">
					<StarOffOutlineIcon :size="18" />
				</button>
				<button v-for="rating in 5"
					:key="rating"
					type="button"
					:disabled="saving"
					:class="{ active: state.rating >= rating }"
					:aria-pressed="state.rating === rating"
					:aria-label="n('proofing_gallery', '%n star', '%n stars', rating)"
					:title="`${n('proofing_gallery', '%n star', '%n stars', rating)} (${rating})`"
					:aria-keyshortcuts="String(rating)"
					@click="emit('mutate', { rating })">
					<StarIcon v-if="state.rating >= rating" class="rating-star--filled" :size="20" />
					<StarOutlineIcon v-else :size="20" />
				</button>
			</div>
			<div class="decision-buttons" role="group" :aria-label="t('proofing_gallery', 'Decision')">
				<button type="button"
					:disabled="saving"
					:class="{ active: state.pick === 'pick' }"
					:aria-pressed="state.pick === 'pick'"
					:title="`${t('proofing_gallery', 'Pick')} (P)`"
					aria-keyshortcuts="P"
					@click="togglePick('pick')">
					<FlagIcon :size="16" /> {{ t('proofing_gallery', 'Pick') }} <kbd>P</kbd>
				</button>
				<button type="button"
					:disabled="saving"
					:class="{ active: state.pick === 'reject' }"
					:aria-pressed="state.pick === 'reject'"
					:title="`${t('proofing_gallery', 'Reject')} (X)`"
					aria-keyshortcuts="X"
					@click="togglePick('reject')">
					<FlagRemoveIcon :size="16" /> {{ t('proofing_gallery', 'Reject') }} <kbd>X</kbd>
				</button>
			</div>
			<div class="color-buttons" role="group" :aria-label="t('proofing_gallery', 'Set color label')">
				<button v-for="color in colors"
					:key="color.value"
					type="button"
					:disabled="saving"
					:class="[`color-${color.value}`, { active: state.color === color.value }]"
					:aria-pressed="state.color === color.value"
					:aria-label="colorKeys?.[color.value] ? `${color.label} ${colorKeys[color.value]}` : color.label"
					:title="colorKeys?.[color.value] ? `${color.label} (${colorKeys[color.value]})` : color.label"
					:aria-keyshortcuts="colorKeys?.[color.value]"
					@click="emit('mutate', { color: color.value })">
					<!-- The key sits on the swatch, so the color labels can be learned by looking. -->
					<span v-if="colorKeys?.[color.value]">{{ colorKeys[color.value] }}</span>
				</button>
			</div>
		</aside>
	</section>
</template>
