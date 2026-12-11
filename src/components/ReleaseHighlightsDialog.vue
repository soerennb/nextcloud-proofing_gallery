<script setup lang="ts">
import HeartOutlineIcon from 'vue-material-design-icons/HeartOutline.vue'
import ImageFilterHdrIcon from 'vue-material-design-icons/ImageFilterHdr.vue'
import PaletteOutlineIcon from 'vue-material-design-icons/PaletteOutline.vue'
import ThemeLightDarkIcon from 'vue-material-design-icons/ThemeLightDark.vue'
import ViewDashboardOutlineIcon from 'vue-material-design-icons/ViewDashboardOutline.vue'
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import { computed, ref } from 'vue'

import type { ReleaseHighlightIcon, ReleaseHighlights } from '../domain/releaseHighlights.ts'

const props = defineProps<{ release: ReleaseHighlights }>()
const emit = defineEmits<{ close: [result: { keepShowing: boolean; readMore: boolean }] }>()

const icons: Record<ReleaseHighlightIcon, unknown> = {
	workspace: ViewDashboardOutlineIcon,
	design: PaletteOutlineIcon,
	gallery: ImageFilterHdrIcon,
	feedback: HeartOutlineIcon,
	theme: ThemeLightDarkIcon,
}
const highlights = computed(() => props.release.highlights())
const keepShowing = ref(true)
let closed = false

function close(readMore: boolean) {
	if (closed) return
	closed = true
	emit('close', { keepShowing: keepShowing.value, readMore })
}
</script>

<template>
	<NcDialog
		:open="true"
		size="normal"
		:name="t('proofing_gallery', 'New in Proofing Gallery {version}', { version: release.version })"
		@update:open="open => { if (!open) close(false) }">
		<div class="release-highlights">
			<p class="release-highlights__intro">
				{{ t('proofing_gallery', 'Proofing Gallery was updated. These are the changes you will notice first.') }}
			</p>
			<ul class="release-highlights__list">
				<li v-for="highlight in highlights" :key="highlight.title">
					<span class="release-highlights__icon" aria-hidden="true">
						<component :is="icons[highlight.icon]" :size="20" />
					</span>
					<div>
						<h3>{{ highlight.title }}</h3>
						<p>{{ highlight.text }}</p>
					</div>
				</li>
			</ul>
			<NcCheckboxRadioSwitch v-model="keepShowing" class="release-highlights__switch">
				{{ t('proofing_gallery', 'Show what’s new after updates') }}
			</NcCheckboxRadioSwitch>
		</div>
		<template #actions>
			<NcButton variant="tertiary" @click="close(true)">
				{{ t('proofing_gallery', 'Read all changes') }}
			</NcButton>
			<NcButton variant="primary" @click="close(false)">
				{{ t('proofing_gallery', 'Got it') }}
			</NcButton>
		</template>
	</NcDialog>
</template>

<style scoped>
.release-highlights { display: grid; gap: 18px; padding-block: 4px 2px; }

.release-highlights__intro { margin: 0; color: var(--studio-muted, var(--color-text-maxcontrast)); text-wrap: pretty; }

.release-highlights__list { display: grid; gap: 16px; margin: 0; padding: 0; list-style: none; }

.release-highlights__list li { display: grid; grid-template-columns: 36px minmax(0, 1fr); align-items: start; gap: 14px; }

.release-highlights__icon {
	display: grid;
	width: 36px;
	height: 36px;
	place-items: center;
	border-radius: 50%;
	background: var(--studio-accent-soft, var(--color-primary-element-light));
	color: var(--studio-accent, var(--color-primary-element-light-text));
}

.release-highlights__list h3 { margin: 0 0 2px; color: var(--studio-ink, var(--color-main-text)); font-size: 15px; font-weight: 700; line-height: 1.35; text-wrap: balance; }

.release-highlights__list p { margin: 0; color: var(--studio-muted, var(--color-text-maxcontrast)); line-height: 1.5; text-wrap: pretty; }

.release-highlights__switch { padding-top: 14px; border-top: 1px solid var(--studio-line, var(--color-border)); }
</style>
