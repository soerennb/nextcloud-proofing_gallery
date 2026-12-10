<script setup lang="ts">
import { computed } from 'vue'

import { galleryKind, galleryKindLabels } from '../domain/galleryKind.ts'
import { galleryKindIcons as icons } from './galleryKindIcons.ts'
import type { GalleryPurpose } from '../types.ts'

const props = defineProps<{ gallery: { purpose: GalleryPurpose; deliveryMode: 'standard' | 'event'; photoBooth?: boolean } }>()

const kind = computed(() => galleryKind(props.gallery))
</script>

<template>
	<span class="gallery-kind-chip" :data-kind="kind">
		<component :is="icons[kind]" :size="14" aria-hidden="true" />
		<span>{{ galleryKindLabels[kind] }}</span>
	</span>
</template>

<style scoped>
.gallery-kind-chip {
	display: inline-flex;
	align-items: center;
	gap: 5px;
	max-width: 100%;
	padding: 3px 8px 3px 6px;
	border-radius: 999px;
	background: var(--studio-surface-raised, var(--color-background-hover));
	color: var(--studio-text, var(--color-main-text));
	font-size: 12px;
	font-weight: 650;
	line-height: 1.3;
	vertical-align: middle;
	white-space: nowrap;
}

.gallery-kind-chip > span { overflow: hidden; text-overflow: ellipsis; }

.gallery-kind-chip :deep(.material-design-icon) { display: inline-flex; flex: 0 0 auto; color: var(--studio-muted, var(--color-text-maxcontrast)); }
</style>
