<script setup lang="ts">
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import { generateUrl } from '@nextcloud/router'
import NcButton from '@nextcloud/vue/components/NcButton'
import { computed } from 'vue'

import { formatRelative } from '../domain/dateFormat.ts'
import { attentionItems, galleryPhase, galleryPhaseLabel } from '../domain/galleryPhase.ts'
import { galleryPhaseHint } from '../domain/galleryPhaseHint.ts'
import type { GalleryWorkspace } from '../domain/gallerySettingsOptions.ts'
import type { Gallery } from '../types.ts'

const props = defineProps<{
	gallery: Gallery
}>()
const emit = defineEmits<{ navigate: [workspace: GalleryWorkspace] }>()

const phase = computed(() => galleryPhase(props.gallery))
const sourceMissing = computed(() => props.gallery.source.type === 'folder' && props.gallery.source.state === 'missing')
const collectsResults = computed(() => props.gallery.settings.mode === 'collaboration' || props.gallery.settings.delivery.guestUploads)
const items = computed(() => attentionItems(props.gallery.attention, sourceMissing.value))
const shareUrl = computed(() => props.gallery.status !== 'archived' && props.gallery.shareToken
	? `${window.location.origin}${generateUrl('/s/{token}', { token: props.gallery.shareToken })}`
	: null)
const lastActivity = computed(() => props.gallery.attention?.lastClientActivityAt
	? formatRelative(props.gallery.attention.lastClientActivityAt)
	: null)

async function copyLink() {
	if (!shareUrl.value) return
	try {
		await navigator.clipboard.writeText(shareUrl.value)
		showSuccess(t('proofing_gallery', 'Client link copied'))
	} catch {
		showError(t('proofing_gallery', 'The link could not be copied.'))
	}
}
</script>

<template>
	<section class="status-panel" :aria-label="t('proofing_gallery', 'Gallery status')">
		<div v-if="sourceMissing && phase !== 'archived'" class="status-panel__phase" data-phase="blocked">
			<strong>{{ t('proofing_gallery', 'Photo folder missing') }}</strong>
			<p>{{ t('proofing_gallery', 'Clients cannot open the gallery until you choose another source folder.') }}</p>
		</div>
		<div v-else class="status-panel__phase" :data-phase="phase">
			<strong>{{ galleryPhaseLabel(phase) }}</strong>
			<p>{{ galleryPhaseHint(phase, { event: gallery.deliveryMode === 'event', collectsResults }) }}</p>
		</div>

		<div v-if="phase !== 'archived'" class="status-panel__card">
			<header class="status-panel__header">
				<h2 class="status-panel__title">
					{{ t('proofing_gallery', 'Client link') }}
				</h2>
				<button v-if="shareUrl && gallery.deliveryMode !== 'event' && gallery.permissions.canManageAccess"
					type="button"
					class="status-panel__more"
					@click="emit('navigate', 'share')">
					{{ t('proofing_gallery', 'All links') }}
				</button>
			</header>
			<p v-if="shareUrl && sourceMissing" class="status-panel__warning">
				{{ t('proofing_gallery', 'Clients cannot open this link until you choose another source folder.') }}
			</p>
			<template v-else-if="shareUrl && gallery.deliveryMode !== 'event'">
				<a class="status-panel__link"
					:href="shareUrl"
					target="_blank"
					rel="noopener">{{ shareUrl.replace(/^https?:\/\//, '') }}</a>
				<div class="status-panel__actions">
					<NcButton variant="secondary" @click="copyLink">
						{{ t('proofing_gallery', 'Copy link') }}
					</NcButton>
					<NcButton variant="secondary"
						:href="shareUrl"
						target="_blank"
						rel="noopener">
						{{ t('proofing_gallery', 'Open as client') }}
					</NcButton>
				</div>
			</template>
			<template v-else-if="gallery.deliveryMode === 'event'">
				<p>{{ t('proofing_gallery', 'Each participant receives a personal link from Event delivery.') }}</p>
				<NcButton v-if="gallery.permissions.canManageAccess" @click="emit('navigate', 'share')">
					{{ t('proofing_gallery', 'Open event delivery') }}
				</NcButton>
			</template>
			<template v-else>
				<p>{{ t('proofing_gallery', 'This gallery has no client link yet.') }}</p>
			</template>
		</div>

		<div v-if="gallery.status === 'published'" class="status-panel__card">
			<h2 class="status-panel__title">
				{{ t('proofing_gallery', 'Waiting for you') }}
			</h2>
			<ul v-if="items.length" class="status-panel__tasks">
				<li v-for="item in items" :key="item.key" :data-tone="item.tone">
					<button type="button" @click="emit('navigate', item.workspace)">
						{{ item.label }}<span aria-hidden="true">→</span>
					</button>
				</li>
			</ul>
			<p v-else>
				{{ t('proofing_gallery', 'Nothing is waiting for you right now.') }}
			</p>
			<small v-if="lastActivity">
				{{ t('proofing_gallery', 'Client active {time}', { time: lastActivity }) }}
			</small>
		</div>
	</section>
</template>

<style scoped>
.status-panel { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr)); gap: 12px; margin-bottom: 20px; }

.status-panel > div { display: grid; align-content: start; gap: 8px; min-width: 0; padding: 18px; border: 1px solid var(--studio-line, var(--color-border)); border-radius: var(--studio-radius, 14px); background: var(--studio-surface, var(--color-main-background)); }

.status-panel__title { margin: 0; font: var(--studio-type-subsection); }

.status-panel__header { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }

.status-panel__more { min-height: 32px; margin: 0; padding: 0 4px; border: 0; background: transparent; color: var(--studio-accent, var(--color-primary-element)); font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; }

.status-panel__more:hover { text-decoration: underline; text-underline-offset: 3px; }

.status-panel__phase strong { font: var(--studio-type-section); letter-spacing: -.015em; }

.status-panel__phase[data-phase="responded"] { border-color: var(--studio-accent, var(--color-primary-element)); background: color-mix(in srgb, var(--studio-accent, var(--color-primary-element)) 8%, var(--studio-surface, var(--color-main-background))); }

.status-panel__phase[data-phase="blocked"] { border-color: var(--color-border-error, var(--color-error)); background: color-mix(in srgb, var(--color-error) 6%, var(--studio-surface, var(--color-main-background))); }

.status-panel p { margin: 0; color: var(--studio-muted, var(--color-text-maxcontrast)); line-height: 1.45; }

.status-panel__phase :deep(.button-vue) { justify-self: start; margin-top: 4px; }

.status-panel__link { overflow: hidden; padding: 8px 10px; border-radius: 8px; background: var(--studio-surface-raised, var(--color-background-hover)); color: var(--studio-ink, var(--color-main-text)); font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }

.status-panel__link:hover { text-decoration: underline; text-underline-offset: 3px; }

.status-panel__actions { display: flex; flex-wrap: wrap; gap: 6px; }

.status-panel__warning { color: var(--color-text-error); font-weight: 600; }

.status-panel__tasks { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }

.status-panel__tasks button { display: flex; justify-content: space-between; width: 100%; min-height: 36px; margin: 0; padding: 6px 10px; border: 0; border-radius: 8px; background: color-mix(in srgb, var(--studio-accent, var(--color-primary-element)) 12%, transparent); color: var(--studio-ink, var(--color-main-text)); font: inherit; font-weight: 650; text-align: start; cursor: pointer; }

.status-panel__tasks li[data-tone="warning"] button { background: var(--color-warning); color: var(--color-warning-text); }

.status-panel__tasks button:hover { filter: brightness(.96); }

.status-panel small { color: var(--studio-muted, var(--color-text-maxcontrast)); }

</style>
