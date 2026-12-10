<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import { computed, ref, watch } from 'vue'

import type { PublicReviewState } from '../publicTypes.ts'
import { formatDate, isOverdue } from '../domain/dateFormat.ts'

const props = defineProps<{
	review: PublicReviewState
	guest: boolean
	nonce: string
	dialogOpen: boolean
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
}>()
const emit = defineEmits<{ identify: []; updated: [state: PublicReviewState]; error: [message: string] }>()
const submitting = ref(false)
const awaitingIdentity = ref(false)
const overdue = computed(() => (props.review.current?.status ?? 'awaiting_feedback') === 'awaiting_feedback' && isOverdue(props.review.dueDate))
function label() {
	return ({
		awaiting_feedback: t('proofing_gallery', 'Waiting for your feedback'),
		submitted: t('proofing_gallery', 'Sent to your photographer'),
		changes_requested: t('proofing_gallery', 'Your photographer asked for changes'),
		approved: t('proofing_gallery', 'Confirmed by your photographer'),
	})[props.review.current?.status ?? 'awaiting_feedback']
}

async function submit() {
	if (!props.guest || !props.nonce) { awaitingIdentity.value = true; emit('identify'); return }
	submitting.value = true
	try {
		const response = await props.request('review/submit', { method: 'POST' })
		const payload = await response.json().catch(() => ({})) as PublicReviewState & { code?: string, message?: string }
		if (response.status === 401 || payload.code === 'invalid_nonce') {
			awaitingIdentity.value = true
			emit('identify')
			return
		}
		if (!response.ok) throw new Error(payload.message || t('proofing_gallery', 'Your feedback could not be sent.'))
		awaitingIdentity.value = false
		emit('updated', payload)
	} catch (exception) { emit('error', exception instanceof Error ? exception.message : String(exception)) } finally { submitting.value = false }
}

watch(() => [props.guest, props.nonce] as const, ([guest, nonce]) => { if (awaitingIdentity.value && guest && nonce) submit() })
watch(() => props.dialogOpen, open => { if (!open && !props.guest) awaitingIdentity.value = false })
</script>

<template>
	<aside class="public-review-bar" :data-state="review.current?.status" aria-live="polite">
		<div><span>{{ t('proofing_gallery', 'Review round {round}', { round: review.current?.round ?? 1 }) }}</span><strong>{{ label() }}</strong><small v-if="review.rules.minimum || review.rules.maximum">{{ t('proofing_gallery', '{minimum}–{maximum} photos', { minimum: review.rules.minimum, maximum: review.rules.maximum || '∞' }) }}</small><small v-if="review.dueDate" :class="{ 'public-review-bar__overdue': overdue }">{{ overdue ? t('proofing_gallery', 'Was due {date}', { date: formatDate(review.dueDate) }) : t('proofing_gallery', 'Due {date}', { date: formatDate(review.dueDate) }) }}</small></div><button v-if="review.current?.status === 'awaiting_feedback'"
			type="button"
			:disabled="submitting"
			@click="submit">
			{{ submitting ? t('proofing_gallery', 'Sending…') : t('proofing_gallery', 'Send feedback') }}
		</button>
	</aside>
</template>

<style scoped src="../styles/PublicReviewBar.css"></style>
