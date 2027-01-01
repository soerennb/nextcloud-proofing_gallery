<script setup lang="ts">
import type { MediaFeedbackCounts } from '../composables/useOwnerMediaFeedback.ts'
import { n, t } from '../l10n.ts'
import { useVirtualizer } from '@tanstack/vue-virtual'
import { computed, nextTick, onMounted, ref, watch } from 'vue'

import CheckIcon from 'vue-material-design-icons/Check.vue'
import FlagIcon from 'vue-material-design-icons/Flag.vue'
import PlayIcon from 'vue-material-design-icons/Play.vue'
import StarIcon from 'vue-material-design-icons/Star.vue'
import HeartIcon from 'vue-material-design-icons/Heart.vue'
import CommentIcon from 'vue-material-design-icons/CommentText.vue'
import CheckCircleIcon from 'vue-material-design-icons/CheckCircle.vue'
import type { IndexedMediaItem, MediaCull } from '../types.ts'
import ProgressiveImage from './ProgressiveImage.vue'

const props = defineProps<{
	items: IndexedMediaItem[]
	states: Record<number, MediaCull>
	activeId: number | null
	selectedIds: number[]
	placement: 'side' | 'bottom'
	size: number
	previewUrl: (fileId: number) => string
	/** Client feedback per file, loaded beside the page; missing entries mean none yet. */
	client?: Record<number, MediaFeedbackCounts>
	hasMore: boolean
	loadingMore: boolean
}>()

const emit = defineEmits<{
	focus: [item: IndexedMediaItem, range: boolean]
	select: [fileId: number]
	'load-more': []
}>()

const root = ref<HTMLElement | null>(null)
const horizontal = computed(() => props.placement === 'bottom')
const itemSize = computed(() => horizontal.value ? Math.round(props.size * 1.25) : Math.max(80, props.size - 12))
const virtualizer = useVirtualizer<HTMLElement, HTMLElement>(computed(() => ({
	count: props.items.length,
	getScrollElement: () => root.value,
	estimateSize: () => itemSize.value,
	horizontal: horizontal.value,
	gap: 8,
	overscan: 5,
	getItemKey: index => props.items[index]?.id ?? index,
})))
const virtualItems = computed(() => virtualizer.value.getVirtualItems())

function stateFor(fileId: number): MediaCull | undefined {
	return props.states[fileId]
}

function focusLabel(item: IndexedMediaItem): string {
	const state = stateFor(item.id)
	const rating = state?.rating
	const label = rating
		? t('proofing_gallery', 'Focus {name}, {rating}', { name: item.name, rating: n('proofing_gallery', '%n star', '%n stars', rating) })
		: t('proofing_gallery', 'Focus {name}', { name: item.name })
	const decided = state?.pick === 'pick'
		? t('proofing_gallery', '{label}, picked', { label })
		: state?.pick === 'reject' ? t('proofing_gallery', '{label}, rejected', { label }) : label
	return clientNote(item.id) ? `${decided}, ${clientNote(item.id)}` : decided
}

function clientNote(fileId: number): string {
	const counts = props.client?.[fileId]
	if (!counts) return ''
	return [
		counts.likes > 0 ? n('proofing_gallery', '%n client like', '%n client likes', counts.likes) : '',
		counts.selections > 0 ? n('proofing_gallery', 'in %n client selection', 'in %n client selections', counts.selections) : '',
		counts.comments > 0 ? n('proofing_gallery', '%n client comment', '%n client comments', counts.comments) : '',
	].filter(Boolean).join(', ')
}

// A placement change switches the scroll axis. Re-anchor the same photo
// after Vue has applied the new track dimensions.
watch([() => props.activeId, horizontal], async ([activeId], [previousId]) => {
	if (activeId === null) return
	const index = props.items.findIndex(item => item.id === activeId)
	if (index < 0) return
	const focused = document.activeElement
	const follow = previousId !== activeId && focused instanceof HTMLElement && root.value?.contains(focused)
	await nextTick()
	virtualizer.value.scrollToIndex(index, { align: previousId === activeId ? 'center' : 'auto' })
	if (follow) {
		await nextTick()
		if (document.activeElement === focused && activeId === props.activeId) {
			root.value?.querySelector<HTMLButtonElement>('.filmstrip-item__focus[aria-current="true"]')?.focus({ preventScroll: true })
		}
	}
})

watch(virtualItems, visible => {
	const last = visible.at(-1)?.index ?? -1
	if (props.hasMore && !props.loadingMore && last >= props.items.length - 4) emit('load-more')
})

watch([horizontal, itemSize, () => props.items.length], () => nextTick(() => virtualizer.value.measure()))
onMounted(() => virtualizer.value.measure())
</script>

<template>
	<nav
		ref="root"
		class="culling-filmstrip"
		:class="`culling-filmstrip--${placement}`"
		:aria-label="t('proofing_gallery', 'Photo filmstrip')">
		<div
			class="culling-filmstrip__track"
			:style="horizontal ? { width: `${virtualizer.getTotalSize()}px` } : { height: `${virtualizer.getTotalSize()}px` }">
			<article
				v-for="virtualItem in virtualItems"
				:key="String(virtualItem.key)"
				class="filmstrip-item"
				:class="{
					'filmstrip-item--active': activeId === items[virtualItem.index].id,
					'filmstrip-item--selected': selectedIds.includes(items[virtualItem.index].id),
					'filmstrip-item--reject': stateFor(items[virtualItem.index].id)?.pick === 'reject',
					'filmstrip-item--pick': stateFor(items[virtualItem.index].id)?.pick === 'pick',
				}"
				:style="horizontal
					? { width: `${virtualItem.size}px`, transform: `translateX(${virtualItem.start}px)` }
					: { height: `${virtualItem.size}px`, transform: `translateY(${virtualItem.start}px)` }">
				<button
					type="button"
					class="filmstrip-item__focus"
					:aria-current="activeId === items[virtualItem.index].id ? 'true' : undefined"
					:aria-label="focusLabel(items[virtualItem.index])"
					@click="emit('focus', items[virtualItem.index], $event.shiftKey)">
					<ProgressiveImage v-if="items[virtualItem.index].mimeType.startsWith('image/')" :src="previewUrl(items[virtualItem.index].id)" :alt="items[virtualItem.index].name" />
					<PlayIcon v-else
						class="filmstrip-item__video"
						:size="22"
						aria-hidden="true" />
					<span v-if="stateFor(items[virtualItem.index].id)?.rating" class="filmstrip-rating"><StarIcon :size="10" /> {{ stateFor(items[virtualItem.index].id)?.rating }}</span>
					<i :class="`color-${stateFor(items[virtualItem.index].id)?.color ?? 'none'}`" />
					<span v-if="clientNote(items[virtualItem.index].id)" class="filmstrip-client" aria-hidden="true">
						<!-- Same symbols as the loupe and Photos: heart for likes, check for selections. -->
						<HeartIcon v-if="(client?.[items[virtualItem.index].id]?.likes ?? 0) > 0" :size="11" />
						<CheckCircleIcon v-if="(client?.[items[virtualItem.index].id]?.selections ?? 0) > 0" :size="11" />
						<CommentIcon v-if="(client?.[items[virtualItem.index].id]?.comments ?? 0) > 0" :size="11" />
					</span>
					<b v-if="stateFor(items[virtualItem.index].id)?.pick === 'pick' || stateFor(items[virtualItem.index].id)?.pick === 'reject'"
						class="filmstrip-decision"
						:class="`filmstrip-decision--${stateFor(items[virtualItem.index].id)?.pick}`"
						aria-hidden="true"><FlagIcon :size="11" /></b>
				</button>
				<button
					type="button"
					class="filmstrip-item__select"
					:aria-pressed="selectedIds.includes(items[virtualItem.index].id)"
					:aria-label="t('proofing_gallery', 'Select {name}', { name: items[virtualItem.index].name })"
					@click="emit('select', items[virtualItem.index].id)">
					<!-- An empty box, not a plus: selecting marks photos, it adds nothing. -->
					<CheckIcon v-if="selectedIds.includes(items[virtualItem.index].id)" :size="14" />
				</button>
			</article>
		</div>
	</nav>
</template>

<style scoped src="./styles/CullingFilmstrip.css"></style>
