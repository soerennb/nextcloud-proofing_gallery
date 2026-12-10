<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import GalleryActionsMenu from './GalleryActionsMenu.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import type { GalleryWorkspace, GalleryWorkspaceItem } from '../domain/gallerySettingsOptions.ts'

const props = defineProps<{ tabs: GalleryWorkspaceItem[]; active: GalleryWorkspace }>()
const emit = defineEmits<{ select: [workspace: GalleryWorkspace] }>()
const strip = ref<HTMLElement | null>(null)
const primary = computed(() => props.tabs.filter(tab => tab.group === 'primary'))
const activeLabel = computed(() => props.tabs.find(tab => tab.id === props.active)?.label ?? '')
async function revealActive() {
	await nextTick()
	const item = strip.value?.querySelector<HTMLElement>('[aria-current="page"]')
	if (!item || !strip.value) return
	const rect = item.getBoundingClientRect(), parent = strip.value.getBoundingClientRect()
	if (rect.left < parent.left) strip.value.scrollLeft -= parent.left - rect.left
	else if (rect.right > parent.right) strip.value.scrollLeft += rect.right - parent.right
}
watch(() => props.active, revealActive)
onMounted(() => { revealActive(); window.addEventListener('resize', revealActive) })
onBeforeUnmount(() => window.removeEventListener('resize', revealActive))
</script>

<template>
	<nav class="workspace-navigation" :aria-label="t('proofing_gallery', 'Gallery settings')">
		<div class="workspace-navigation__mobile">
			<GalleryActionsMenu named :label="t('proofing_gallery', 'Switch gallery section, current: {section}', { section: activeLabel })">
				<template #trigger>
					<span>{{ activeLabel }}</span><ChevronDownIcon aria-hidden="true" :size="16" />
				</template>
				<button v-for="tab in tabs.filter(item => item.group !== 'mode')"
					:key="tab.id"
					class="workspace-menu-item"
					type="button"
					role="menuitem"
					:aria-current="active === tab.id ? 'page' : undefined"
					@click="emit('select', tab.id)">
					{{ tab.label }}
				</button>
			</GalleryActionsMenu>
		</div>
		<div ref="strip" class="workspace-navigation__tabs">
			<button v-for="tab in primary"
				:key="tab.id"
				type="button"
				:aria-current="active === tab.id ? 'page' : undefined"
				@click="emit('select', tab.id)">
				{{ tab.label }}
			</button>
		</div>
	</nav>
</template>

<style scoped>
.workspace-navigation { position: sticky; z-index: 12; top: 0; display: flex; min-width: 0; align-items: center; gap: 16px; margin-top: 0; padding-block: 4px; border-bottom: 1px solid var(--studio-line); background: var(--studio-canvas); }

.workspace-navigation__tabs { display: flex; min-width: 0; flex: 1; gap: 4px; overflow-x: auto; scrollbar-width: thin; }

.workspace-navigation__tabs button { flex: none; min-height: 44px; padding: 0 12px; border: 0; border-radius: 8px; background: transparent; color: var(--studio-muted); font: inherit; font-weight: 650; cursor: pointer; }

.workspace-navigation__tabs button:hover { background: var(--studio-surface-raised); color: var(--studio-ink); }

.workspace-navigation__tabs button[aria-current='page'] { background: var(--studio-accent-soft); color: var(--studio-accent); }

.workspace-navigation__mobile { display: none; }

.workspace-menu-item { font: inherit; }

@media (max-width: 700px) {
	.workspace-navigation__tabs { display: none; }
	.workspace-navigation__mobile { display: block; min-width: 0; }
	.workspace-navigation__mobile :deep(.gallery-actions__trigger) { min-height: 44px; }
}
</style>
