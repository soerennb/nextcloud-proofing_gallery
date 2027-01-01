<script setup lang="ts">
import { n, t } from '../l10n.ts'

import type { PublicGalleryFilter } from '../composables/usePublicGalleryFilter.ts'

defineProps<{ counts: { selected: number; liked: number } }>()
const filter = defineModel<PublicGalleryFilter>({ required: true })
</script>

<template>
	<div v-if="counts.selected || counts.liked"
		class="gallery-filter"
		role="radiogroup"
		:aria-label="t('proofing_gallery', 'Show photos')">
		<button type="button"
			role="radio"
			:aria-checked="filter === 'all'"
			@click="filter = 'all'">
			{{ t('proofing_gallery', 'All photos') }}
		</button>
		<button v-if="counts.selected"
			type="button"
			role="radio"
			:aria-checked="filter === 'selected'"
			@click="filter = 'selected'">
			{{ n('proofing_gallery', 'My selection · %n', 'My selection · %n', counts.selected) }}
		</button>
		<button v-if="counts.liked"
			type="button"
			role="radio"
			:aria-checked="filter === 'liked'"
			@click="filter = 'liked'">
			{{ n('proofing_gallery', 'Liked · %n', 'Liked · %n', counts.liked) }}
		</button>
	</div>
</template>

<style scoped>
.gallery-filter { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 12px; }

.gallery-filter button { min-height: 36px; margin: 0; padding: 0 14px; border: 1px solid var(--gallery-border); border-radius: 999px; background: transparent; color: var(--gallery-text); cursor: pointer; font: inherit; font-size: 14px; font-weight: 550; }

.gallery-filter button:hover { background: var(--gallery-surface); }

.gallery-filter button[aria-checked='true'] { border-color: var(--gallery-text); background: var(--gallery-text); color: var(--gallery-bg); }

.gallery-filter button:focus-visible { outline: 2px solid var(--gallery-accent-readable); outline-offset: 2px; }

@media (forced-colors: active) {
	.gallery-filter button[aria-checked='true'] { border-color: Highlight; outline: 2px solid Highlight; }
}
</style>
