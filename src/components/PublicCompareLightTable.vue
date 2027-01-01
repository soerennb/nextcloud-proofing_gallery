<script setup lang="ts">
import { n, t } from '../l10n.ts'
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import MagnifyMinusIcon from 'vue-material-design-icons/MagnifyMinus.vue'
import MagnifyPlusIcon from 'vue-material-design-icons/MagnifyPlus.vue'

import type { MediaItem } from '../publicTypes.ts'

const props = defineProps<{
	items: MediaItem[]
	showFilenames?: boolean
	previewUrl(item: MediaItem, width?: number, height?: number, mode?: 'cover' | 'fit'): string
}>()
const emit = defineEmits<{ close: []; remove: [fileId: number]; keep: [fileId: number, shownIds: number[]] }>()
const scale = ref(1)
const pan = ref({ x: 0, y: 0 })
const slider = ref(50)
const viewportWidth = ref(window.innerWidth)
const dragging = ref<{ x: number; y: number; panX: number; panY: number } | null>(null)
const mobile = computed(() => viewportWidth.value <= 700)
// A wipe only reads when both frames line up; portrait against landscape falls back to the stacked grid.
const wipeComparable = computed(() => {
	const [first, second] = props.items
	if (!first?.width || !first.height || !second?.width || !second.height) return true
	return Math.abs(Math.log((first.width / first.height) / (second.width / second.height))) < 0.1
})
const label = (item: MediaItem) => props.showFilenames ? item.name : t('proofing_gallery', 'Photo {number}', { number: props.items.indexOf(item) + 1 })
const transform = computed(() => `translate(${pan.value.x}px, ${pan.value.y}px) scale(${scale.value})`)

function zoom(delta: number) {
	scale.value = Math.min(5, Math.max(1, scale.value + delta))
	if (scale.value === 1) pan.value = { x: 0, y: 0 }
}
function onWheel(event: WheelEvent) { event.preventDefault(); zoom(event.deltaY < 0 ? 0.25 : -0.25) }
function pointerDown(event: PointerEvent) {
	if (mobile.value || scale.value <= 1) return
	;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
	dragging.value = { x: event.clientX, y: event.clientY, panX: pan.value.x, panY: pan.value.y }
}
function pointerMove(event: PointerEvent) {
	if (!dragging.value) return
	pan.value = { x: dragging.value.panX + event.clientX - dragging.value.x, y: dragging.value.panY + event.clientY - dragging.value.y }
}
function pointerUp() { dragging.value = null }
const wipe = computed(() => mobile.value && props.items.length >= 2 && wipeComparable.value)
// Keeping one photo is the decision a comparison exists for: the others on screen leave the selection.
function keep(item: MediaItem) { emit('keep', item.id, (wipe.value ? props.items.slice(0, 2) : props.items).map(value => value.id)) }
const table = useTemplateRef<HTMLElement>('table')
const opener = document.activeElement
function onKeydown(event: KeyboardEvent) {
	if (event.key === 'Escape') emit('close')
	if (event.key !== 'Tab') return
	const controls = [...table.value?.querySelectorAll<HTMLElement>('button, input') ?? []]
	const edge = event.shiftKey ? controls[0] : controls.at(-1)
	if (document.activeElement !== edge && table.value?.contains(document.activeElement) && document.activeElement !== table.value) return
	event.preventDefault()
	;(event.shiftKey ? controls.at(-1) : controls[0])?.focus()
}
function resize() { viewportWidth.value = window.innerWidth }
onMounted(() => { table.value?.focus(); document.body.style.overflow = 'hidden'; window.addEventListener('keydown', onKeydown); window.addEventListener('resize', resize) })
onBeforeUnmount(() => { if (opener instanceof HTMLElement) opener.focus(); document.body.style.overflow = ''; window.removeEventListener('keydown', onKeydown); window.removeEventListener('resize', resize) })
</script>

<template>
	<div ref="table"
		class="compare-table"
		tabindex="-1"
		role="dialog"
		aria-modal="true"
		:aria-label="t('proofing_gallery', 'Compare photos')">
		<header>
			<div><strong>{{ t('proofing_gallery', 'Compare photos') }}</strong><span>{{ t('proofing_gallery', 'Keep the photo you prefer, or remove the ones you do not want.') }}</span></div>
			<div v-if="!mobile" class="compare-table__zoom">
				<button type="button" :aria-label="t('proofing_gallery', 'Zoom out')" @click="zoom(-.25)">
					<MagnifyMinusIcon :size="18" />
				</button>
				<span>{{ scale === 1 ? t('proofing_gallery', 'Fit') : `${Math.round(scale * 100)} %` }}</span>
				<button type="button" :aria-label="t('proofing_gallery', 'Zoom in')" @click="zoom(.25)">
					<MagnifyPlusIcon :size="18" />
				</button>
				<button v-if="scale !== 1" type="button" @click="scale = 1; pan = { x: 0, y: 0 }">
					{{ t('proofing_gallery', 'Fit') }}
				</button>
			</div>
			<button class="compare-table__close"
				type="button"
				:aria-label="t('proofing_gallery', 'Close')"
				@click="emit('close')">
				<CloseIcon :size="18" />
			</button>
		</header>

		<div v-if="wipe" class="compare-table__ab">
			<div class="compare-table__ab-image">
				<img :src="previewUrl(items[1]!, 1800, 1800, 'fit')" :alt="label(items[1]!)">
			</div>
			<div class="compare-table__ab-image compare-table__ab-image--top" :style="{ clipPath: `inset(0 ${100 - slider}% 0 0)` }">
				<img :src="previewUrl(items[0]!, 1800, 1800, 'fit')" :alt="label(items[0]!)">
			</div>
			<i :style="{ left: `${slider}%` }" />
			<input v-model.number="slider"
				type="range"
				min="0"
				max="100"
				:aria-label="t('proofing_gallery', 'Move comparison divider')">
			<span class="compare-table__label compare-table__label--a" aria-hidden="true">A</span><span class="compare-table__label compare-table__label--b" aria-hidden="true">B</span>
			<p class="compare-table__names">
				<span><b>A</b> {{ showFilenames ? items[0]!.name : '' }}</span><span><b>B</b> {{ showFilenames ? items[1]!.name : '' }}</span>
			</p>
		</div>
		<div v-else class="compare-table__grid" :class="`compare-table__grid--${items.length}`">
			<figure v-for="(item, index) in items"
				:key="item.id"
				@wheel="onWheel"
				@pointerdown="pointerDown"
				@pointermove="pointerMove"
				@pointerup="pointerUp"
				@pointercancel="pointerUp">
				<div class="compare-table__frame">
					<img :src="previewUrl(item, 2200, 2200, 'fit')"
						:alt="label(item)"
						:style="{ transform }"
						draggable="false">
				</div>
				<!-- The caption sits under the photo, so it never covers part of the picture. -->
				<figcaption>
					<span>{{ index + 1 }}</span><strong>{{ label(item) }}</strong>
					<button type="button"
						class="compare-table__keep"
						:aria-label="t('proofing_gallery', 'Keep {name}, remove the others', { name: label(item) })"
						@click.stop="keep(item)">
						{{ t('proofing_gallery', 'Keep this one') }}
					</button>
					<button type="button" :aria-label="t('proofing_gallery', 'Remove {name} from compare', { name: label(item) })" @click.stop="emit('remove', item.id)">
						{{ t('proofing_gallery', 'Remove') }}
					</button>
				</figcaption>
			</figure>
		</div>
		<!-- A div, not a footer: Nextcloud pins every footer on public pages to the bottom edge. -->
		<div v-if="wipe" class="compare-table__footer">
			<div class="compare-table__decide">
				<button v-for="(item, index) in items.slice(0, 2)"
					:key="item.id"
					type="button"
					class="compare-table__keep"
					:aria-label="t('proofing_gallery', 'Keep {name}, remove the others', { name: label(item) })"
					@click="keep(item)">
					{{ t('proofing_gallery', 'Keep {letter}', { letter: index === 0 ? 'A' : 'B' }) }}
				</button>
			</div>
			<span v-if="items.length > 2">{{ n('proofing_gallery', '%n more photo follows after this choice.', '%n more photos follow after this choice.', items.length - 2) }}</span>
		</div>
	</div>
</template>

<style scoped src="./styles/PublicCompareLightTable.css"></style>
