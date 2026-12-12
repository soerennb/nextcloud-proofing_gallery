<script setup lang="ts">
import { t } from '../l10n.ts'
import GalleryActionsMenu from './GalleryActionsMenu.vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ChevronDownIcon from 'vue-material-design-icons/ChevronDown.vue'
import CullIcon from 'vue-material-design-icons/ImageFilterCenterFocus.vue'
import type { GalleryWorkspace, GalleryWorkspaceItem } from '../domain/gallerySettingsOptions.ts'

const props = defineProps<{ tabs: GalleryWorkspaceItem[]; active: GalleryWorkspace }>()
const emit = defineEmits<{ select: [workspace: GalleryWorkspace] }>()
const strip = ref<HTMLElement | null>(null)
const primary = computed(() => props.tabs.filter(tab => tab.group === 'primary'))
// Culling opens a full-screen mode, so it sits apart from the tabs as one clear entry point.
const modes = computed(() => props.tabs.filter(tab => tab.group === 'mode'))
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
				<button v-for="tab in [...primary, ...modes]"
					:key="tab.id"
					class="workspace-menu-item"
					type="button"
					role="menuitem"
					:aria-current="active === tab.id ? 'page' : undefined"
					@click="emit('select', tab.id)">
					{{ tab.id === 'cull' ? t('proofing_gallery', 'Cull photos') : tab.label }}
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
		<button v-for="tab in modes"
			:key="tab.id"
			class="workspace-navigation__mode"
			type="button"
			:aria-current="active === tab.id ? 'page' : undefined"
			@click="emit('select', tab.id)">
			<CullIcon v-if="tab.id === 'cull'" :size="18" aria-hidden="true" />
			{{ tab.id === 'cull' ? t('proofing_gallery', 'Cull photos') : tab.label }}
		</button>
		<!-- On phones the way back shares this row, so the header above the content stays short. -->
		<div v-if="$slots.end" class="workspace-navigation__end">
			<slot name="end" />
		</div>
	</nav>
</template>

<style scoped>
.workspace-navigation { position: sticky; z-index: 12; top: 0; display: flex; min-width: 0; align-items: center; gap: 16px; margin-top: 0; padding-block: 0; border-bottom: 1px solid var(--studio-line); background: var(--studio-canvas); }

.workspace-navigation__tabs { display: flex; min-width: 0; flex: 1; gap: 8px; overflow-x: auto; scrollbar-width: thin; }

.workspace-navigation__tabs button { flex: none; min-height: 48px; padding: 0 10px; border: 0; border-radius: 0; background: transparent; color: var(--studio-muted); font: inherit; font-weight: 650; cursor: pointer; }

.workspace-navigation__tabs button:hover { box-shadow: inset 0 -2px 0 var(--studio-line-strong); color: var(--studio-ink); }

.workspace-navigation__tabs button[aria-current='page'] { box-shadow: inset 0 -2px 0 var(--studio-accent); color: var(--studio-ink); }

.workspace-navigation__mode { display: inline-flex; flex: none; min-height: 36px; align-items: center; gap: 6px; padding: 0 14px; border: 1px solid var(--studio-line-strong); border-radius: 999px; background: var(--studio-surface); color: var(--studio-ink); font: inherit; font-weight: 650; cursor: pointer; }

.workspace-navigation__mode:hover { border-color: var(--studio-accent); color: var(--studio-accent); }

.workspace-navigation__mode:focus-visible,
.workspace-navigation__tabs button:focus-visible { outline: 2px solid var(--studio-accent); outline-offset: -2px; }

.workspace-navigation__mobile { display: none; }

.workspace-navigation__end { display: none; }

.workspace-menu-item { font: inherit; }

@media (max-width: 700px) {
	/* Nextcloud's navigation toggle stays in the top-left corner while this bar sticks. */
	.workspace-navigation { padding-inline-start: 36px; }
	.workspace-navigation__tabs,
	.workspace-navigation__mode { display: none; }
	.workspace-navigation__mobile { display: block; min-width: 0; }
	.workspace-navigation__mobile :deep(.gallery-actions__trigger) { min-height: 44px; }
	.workspace-navigation__end { display: flex; margin-inline-start: auto; }
}
</style>
