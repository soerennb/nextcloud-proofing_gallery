<script setup lang="ts">
import { computed } from 'vue'

// The one way a client link address appears in the studio: the path with its token in monospace,
// shortened from the start so the token stays visible, the full address in the tooltip.
const props = defineProps<{ url: string }>()

const tokenPath = computed(() => props.url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/index\.php/, '').replace(/\/$/, '') || props.url)
</script>

<template>
	<a class="client-link-address"
		:href="url"
		:title="url"
		target="_blank"
		rel="noopener noreferrer"><bdi>{{ tokenPath }}</bdi></a>
</template>

<style scoped>
/* Right-to-left only for truncation: the token at the end stays visible, the start gives way. */
.client-link-address { overflow: hidden; min-width: 0; padding-block: 6px; color: var(--studio-ink, var(--color-main-text)); font-family: ui-monospace, monospace; font-size: 13px; text-align: left; text-overflow: ellipsis; white-space: nowrap; direction: rtl; }

.client-link-address:hover { color: var(--studio-accent); text-decoration: underline; text-underline-offset: 3px; }

.client-link-address:focus-visible { outline: 2px solid var(--studio-accent); outline-offset: 2px; border-radius: 4px; }
</style>
