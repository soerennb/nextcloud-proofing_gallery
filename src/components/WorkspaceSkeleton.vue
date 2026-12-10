<script setup lang="ts">
import { t } from '@nextcloud/l10n'

withDefaults(defineProps<{ tiles?: number }>(), { tiles: 8 })
</script>

<template>
	<div class="workspace-skeleton" role="status" :aria-label="t('proofing_gallery', 'Loading…')">
		<span class="workspace-skeleton__bar" />
		<div class="workspace-skeleton__grid">
			<span v-for="tile in tiles" :key="tile" />
		</div>
	</div>
</template>

<style scoped>
.workspace-skeleton { display: grid; gap: 18px; padding-block: 8px; }

.workspace-skeleton__bar { width: min(320px, 60%); height: 18px; border-radius: 6px; }

.workspace-skeleton__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 180px), 1fr)); gap: 12px; }

.workspace-skeleton__grid span { aspect-ratio: 4 / 3; border-radius: var(--studio-radius-small, 10px); }

.workspace-skeleton__bar, .workspace-skeleton__grid span { background: var(--studio-surface-raised, var(--color-background-dark)); animation: workspace-skeleton-pulse 1.4s ease-in-out infinite; }

@keyframes workspace-skeleton-pulse { 50% { opacity: .55; } }

@media (prefers-reduced-motion: reduce) {
	.workspace-skeleton__bar, .workspace-skeleton__grid span { animation: none; }
}
</style>
