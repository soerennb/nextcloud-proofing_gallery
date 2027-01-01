<script setup lang="ts">
import { n, t } from '../l10n.ts'
import { computed } from 'vue'

import type { PublicReviewState } from '../publicTypes.ts'
import { reviewIsOpen } from '../domain/publicGalleryStatus.ts'
import { formatDate, isOverdue } from '../domain/dateFormat.ts'
import { selectionRangeLabel } from '../domain/selectionRules.ts'

const props = defineProps<{ review: PublicReviewState }>()
const emit = defineEmits<{ choose: []; send: [] }>()
const open = computed(() => reviewIsOpen(props.review.current))
const overdue = computed(() => open.value && isOverdue(props.review.dueDate))
const draft = computed(() => open.value && props.review.progress?.status === 'open' ? props.review.progress.count : 0)
const range = computed(() => selectionRangeLabel(props.review.rules))
const label = computed(() => {
	const round = props.review.current
	if (round?.status === 'submitted') return round.mine ? t('proofing_gallery', 'Sent to your photographer') : t('proofing_gallery', 'A selection was sent for this link')
	if (round?.status === 'changes_requested') return t('proofing_gallery', 'Your photographer asked for changes')
	if (round?.status === 'approved') return t('proofing_gallery', 'Confirmed by your photographer')
	return t('proofing_gallery', 'Waiting for your feedback')
})
</script>

<template>
	<aside class="public-review-bar" :data-state="review.current?.status" aria-live="polite">
		<div>
			<span>{{ t('proofing_gallery', 'Review round {round}', { round: review.current?.round ?? 1 }) }}</span>
			<strong>{{ label }}</strong>
			<small v-if="review.current?.submittedLate && review.current.status === 'submitted'">{{ t('proofing_gallery', 'Submitted late') }}</small>
			<small v-if="draft">{{ n('proofing_gallery', '%n photo saved, not sent yet', '%n photos saved, not sent yet', draft) }}</small>
			<small v-else-if="review.current?.mine && review.progress">{{ n('proofing_gallery', '%n photo sent', '%n photos sent', review.progress.count) }}</small>
			<small v-if="open && range">{{ range }}</small>
			<small v-if="review.dueDate && open" :class="{ 'public-review-bar__overdue': overdue }">
				{{ overdue ? t('proofing_gallery', 'Was due {date}', { date: formatDate(review.dueDate) }) : t('proofing_gallery', 'Due {date}', { date: formatDate(review.dueDate) }) }}
			</small>
		</div>
		<!-- Sending always goes through the selection form, so the photos sent are the ones shown. -->
		<button v-if="open" type="button" @click="draft ? emit('send') : emit('choose')">
			{{ draft ? t('proofing_gallery', 'Send selection') : t('proofing_gallery', 'Choose photos') }}
		</button>
	</aside>
</template>

<style scoped src="../styles/PublicReviewBar.css"></style>
