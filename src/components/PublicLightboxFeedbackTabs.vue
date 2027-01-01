<script setup lang="ts">
import { t } from '../l10n.ts'
import { computed, nextTick, useId } from 'vue'

import type { CollaborationState } from '../publicTypes.ts'
import PublicLightboxPinThreads from './PublicLightboxPinThreads.vue'

type Comment = CollaborationState['comments'][number]

const props = defineProps<{
	readOnly?: boolean
	canAnnotate: boolean
	comments: CollaborationState['comments']
	annotationNumbers: Map<number, number[]>
	editingCommentId: number | null
	editingCommentBody: string
}>()
const emit = defineEmits<{
	'update:editing-comment-body': [value: string]
	'start-annotation': []
	'open-thread': [commentId: number]
	edit: [comment: Comment]
	save: [commentId: number]
	'cancel-edit': []
	delete: [commentId: number]
}>()
const selectedTab = defineModel<'comments' | 'pins'>({ required: true })
const id = useId()
const counts = computed(() => {
	const result = { pins: 0, comments: 0 }
	for (const comment of props.comments) {
		if (comment.deletedAt === null && typeof comment.resolvedAt !== 'number') result[comment.annotations.length ? 'pins' : 'comments']++
	}
	return result
})
async function navigate(event: KeyboardEvent) {
	if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return
	event.preventDefault()
	const pins = event.key === 'End' || (event.key !== 'Home' && selectedTab.value === 'comments')
	selectedTab.value = pins ? 'pins' : 'comments'
	await nextTick()
	document.getElementById(id + '-' + selectedTab.value)?.focus()
}
const canViewPins = computed(() => props.canAnnotate || (props.readOnly && props.comments.some(comment => comment.annotations.length > 0)))
</script>

<template>
	<!-- One tab is no choice: without pins the comments show directly. -->
	<nav v-if="canViewPins"
		class="feedback-tabs"
		role="tablist"
		:aria-label="t('proofing_gallery', 'Feedback')"
		@keydown="navigate">
		<button :id="id + '-comments'"
			type="button"
			role="tab"
			:aria-controls="id + '-comments-panel'"
			:tabindex="selectedTab === 'comments' ? 0 : -1"
			:aria-label="t('proofing_gallery', 'Whole photo')"
			:aria-describedby="id + '-comments-count'"
			:aria-selected="selectedTab === 'comments'"
			:class="{ 'feedback-tabs__tab--active': selectedTab === 'comments' }"
			@click="selectedTab = 'comments'">
			{{ t('proofing_gallery', 'Whole photo') }} <span :id="id + '-comments-count'">({{ counts.comments }})</span>
		</button>
		<button :id="id + '-pins'"
			type="button"
			role="tab"
			:aria-controls="id + '-pins-panel'"
			:tabindex="selectedTab === 'pins' ? 0 : -1"
			:aria-label="t('proofing_gallery', 'Marked spots')"
			:aria-describedby="id + '-pins-count'"
			:aria-selected="selectedTab === 'pins'"
			:class="{ 'feedback-tabs__tab--active': selectedTab === 'pins' }"
			@click="selectedTab = 'pins'">
			{{ t('proofing_gallery', 'Marked spots') }} <span :id="id + '-pins-count'">({{ counts.pins }})</span>
		</button>
	</nav>
	<div :id="id + '-comments-panel'"
		:role="canViewPins ? 'tabpanel' : undefined"
		:aria-labelledby="canViewPins ? id + '-comments' : undefined"
		:hidden="canViewPins && selectedTab !== 'comments'">
		<slot v-if="selectedTab === 'comments' || !canViewPins" name="comments" />
	</div>
	<div v-if="canViewPins"
		:id="id + '-pins-panel'"
		role="tabpanel"
		:aria-labelledby="id + '-pins'"
		:hidden="selectedTab !== 'pins'">
		<div v-if="selectedTab === 'pins'" class="pin-feedback">
			<button v-if="canAnnotate && !readOnly"
				type="button"
				class="pin-feedback__add"
				@click="emit('start-annotation')">
				{{ t('proofing_gallery', 'Mark a spot') }}
			</button>
			<small v-if="canAnnotate && !readOnly">{{ t('proofing_gallery', 'Point to the spot in the photo you want to comment on.') }}</small>
			<PublicLightboxPinThreads
				:comments="comments"
				:read-only="readOnly"
				:annotation-numbers="annotationNumbers"
				:editing-comment-id="editingCommentId"
				:editing-comment-body="editingCommentBody"
				@open="emit('open-thread', $event)"
				@edit="emit('edit', $event)"
				@save="emit('save', $event)"
				@update:editing-comment-body="emit('update:editing-comment-body', $event)"
				@cancel-edit="emit('cancel-edit')"
				@delete="emit('delete', $event)" />
		</div>
	</div>
</template>

<style scoped>
.feedback-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin: 0 0 12px; padding: 3px; border-radius: 10px; background: var(--ion-color-light); }

.feedback-tabs button { min-height: 44px; padding: 0 4px; border: 0; border-radius: 7px; background: transparent; color: var(--ion-color-medium); font: inherit; font-size: 12px; font-weight: 700; }

.feedback-tabs button:hover { color: var(--ion-text-color); }

.feedback-tabs button:focus-visible { outline: 2px solid var(--gallery-accent); outline-offset: -2px; }

.feedback-tabs button.feedback-tabs__tab--active { background: var(--ion-background-color); box-shadow: 0 1px 4px rgb(0 0 0 / 18%); color: var(--ion-text-color); }

.pin-feedback { display: grid; gap: 10px; }

.pin-feedback .pin-feedback__add { min-height: 44px; border: 0; border-radius: 10px; background: var(--gallery-accent); color: var(--proofing-public-accent-contrast, #000); font: inherit; font-weight: 700; }

.pin-feedback > small { margin-bottom: 4px; color: var(--ion-color-medium); line-height: 1.4; }
</style>
