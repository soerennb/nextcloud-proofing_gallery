<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { queuedPreview } from '../services/previewQueue.ts'

const props = withDefaults(defineProps<{
	src: string
	alt?: string
	priority?: boolean
	fetchPriority?: 'auto' | 'low'
	direct?: boolean
	instant?: boolean
}>(), {
	alt: '',
	priority: false,
	fetchPriority: undefined,
	direct: false,
	instant: false,
})
const emit = defineEmits<{ load: [event: Event]; error: [] }>()
const loadedSource = ref('')
const ready = ref(false)
const failed = ref(false)
let controller: AbortController | undefined

function release() {
	controller?.abort()
	controller = undefined
	if (loadedSource.value.startsWith('blob:')) URL.revokeObjectURL(loadedSource.value)
	loadedSource.value = ''
	ready.value = false
}

watch(() => props.src, async source => {
	release()
	if (props.priority || props.direct) {
		// The server-rendered preload and the first image now share the exact URL,
		// allowing the browser to reuse the response for LCP without a blob fetch.
		loadedSource.value = source
		return
	}
	controller = new AbortController()
	try {
		loadedSource.value = await queuedPreview(source, controller, props.priority)
	} catch (error) {
		if (!(error instanceof DOMException && error.name === 'AbortError')) fail()
	}
}, { immediate: true })

// A preview lost to a dropped connection comes back with it.
function retry() {
	if (!failed.value) return
	failed.value = false
	const source = props.src
	loadedSource.value = ''
	void nextTick(() => { if (props.src === source) loadedSource.value = source })
}
function fail() { failed.value = true; emit('error') }
onMounted(() => window.addEventListener('online', retry))
onBeforeUnmount(() => { window.removeEventListener('online', retry); release() })
</script>

<template>
	<span class="progressive-image" :class="{ 'progressive-image--ready': ready, 'progressive-image--instant': instant }">
		<img
			v-if="loadedSource"
			:src="loadedSource"
			:alt="alt"
			:fetchpriority="priority ? 'high' : fetchPriority"
			:loading="priority ? 'eager' : 'lazy'"
			decoding="async"
			@load="ready = true; failed = false; emit('load', $event)"
			@error="fail">
	</span>
</template>

<style scoped>
.progressive-image {
	display: block;
	width: 100%;
	height: 100%;
	background: color-mix(in srgb, currentColor 7%, transparent);
}

.progressive-image img {
	display: block;
	width: 100%;
	height: 100%;
	opacity: 0;
	object-fit: inherit;
	transition: opacity 160ms ease;
}

.progressive-image--ready img { opacity: 1; }

.progressive-image--instant img { opacity: 1; transition: none; }

@media (prefers-reduced-motion: reduce) {
	.progressive-image img { transition: none; }
}
</style>
