<script setup lang="ts">
import { t } from '../l10n.ts'
import PublicEventLinkRequest from './PublicEventLinkRequest.vue'

defineProps<{
	title: string
	text: string
	live?: boolean
	/** A search without results offers to clear it. */
	searching?: boolean
	/** The studio's public contact (mailto: or web address), offered where a guest has to ask for their link. */
	contactHref?: string | null
	studio?: string
	/** On an event's main link, guests may ask for their personal link again (needs the share token). */
	linkRequestToken?: string | null
}>()
const emit = defineEmits<{ 'clear-search': [] }>()
</script>

<template>
	<div class="public-gallery__message">
		<span v-if="live" class="proofing-live-badge">{{ t('proofing_gallery', 'Live') }}</span>
		<h2>{{ title }}</h2>
		<p>{{ text }}</p>
		<button v-if="searching" type="button" @click="emit('clear-search')">
			{{ t('proofing_gallery', 'Clear search') }}
		</button>
		<PublicEventLinkRequest v-if="!searching && linkRequestToken" :token="linkRequestToken" />
		<a v-if="!searching && contactHref" class="public-gallery__contact" :href="contactHref">
			{{ studio ? t('proofing_gallery', 'Contact {studio}', { studio }) : t('proofing_gallery', 'Contact the photographer') }}
		</a>
	</div>
</template>
