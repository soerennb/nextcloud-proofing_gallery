<script setup lang="ts">
import CommentOutlineIcon from 'vue-material-design-icons/CommentOutline.vue'
import { commentBadgeLabel, commentBadgeText } from '../domain/commentBadges.ts'
import type { CommentBadgeSummary } from '../domain/commentBadges.ts'

defineProps<{ summary?: CommentBadgeSummary; folder?: boolean; action?: boolean }>()
</script>

<template>
	<component :is="action ? 'button' : 'span'"
		v-if="summary && summary.count > 0"
		class="comment-badge"
		:class="{ 'comment-badge--unread': summary.hasUnread }"
		:title="commentBadgeLabel(summary, folder)"
		:aria-label="commentBadgeLabel(summary, folder)"
		:type="action ? 'button' : undefined"
		:role="action ? undefined : 'img'">
		<CommentOutlineIcon :size="30" aria-hidden="true" />
		<span class="comment-badge__count" aria-hidden="true">{{ ' ' + commentBadgeText(summary.count) }}</span>
	</component>
</template>

<style scoped>
.comment-badge { position: absolute; z-index: 1; inset-inline-end: 8px; bottom: 8px; display: grid; width: 36px; height: 34px; place-items: center; border: 1px solid var(--gallery-border, var(--color-border)); border-radius: 6px; background: var(--gallery-surface-raised, var(--color-background-dark)); color: var(--gallery-text, var(--color-main-text)); font-size: 11px; font-weight: 650; line-height: 1; pointer-events: auto; }

button.comment-badge { min-height: 34px; margin: 0; padding: 0; cursor: pointer; }

button.comment-badge:focus-visible { outline: 2px solid currentcolor; outline-offset: 2px; }

.comment-badge--unread::after { position: absolute; top: -3px; inset-inline-end: -3px; width: 9px; height: 9px; border: 2px solid var(--gallery-surface-raised, var(--color-background-dark)); border-radius: 50%; background: currentcolor; content: ''; }

.comment-badge--unread { background: var(--gallery-accent, var(--color-primary-element)); color: var(--ion-color-primary-contrast, var(--color-primary-element-text)); }

.comment-badge__count { position: absolute; top: 9px; inset-inline: 5px; text-align: center; font-variant-numeric: tabular-nums; }
</style>
