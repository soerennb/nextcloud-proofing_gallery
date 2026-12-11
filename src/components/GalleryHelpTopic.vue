<script setup lang="ts">
/* eslint-disable vue/no-v-html -- The excerpt comes from the same trusted documentation build as HelpView. */
import { getLanguage } from '@nextcloud/l10n'
import { t } from '../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import HelpCircleOutlineIcon from 'vue-material-design-icons/HelpCircleOutline.vue'
import { computed, nextTick, ref } from 'vue'

const props = defineProps<{ topic: 'xmp' | 'review' | 'expiry' | 'privacy' }>()
const headings = {
	xmp: ['Metadata and XMP', 'Metadaten und XMP'],
	review: ['Review rounds and Nextcloud follow-up', 'Prüfrunden und Nextcloud-Nachverfolgung'],
	expiry: ['Client link expiration', 'Ablauf eines Kundenlinks'],
	privacy: ['Export gallery data', 'Galeriedaten exportieren'],
}
const label = computed(() => ({
	xmp: t('proofing_gallery', 'Help with XMP'),
	review: t('proofing_gallery', 'Help with review rounds'),
	expiry: t('proofing_gallery', 'Help with link expiration'),
	privacy: t('proofing_gallery', 'Help with data export'),
})[props.topic])
const open = ref(false)
const excerpt = ref('')
const loading = ref(false)
let returnFocus: HTMLElement | null = null

async function show() {
	returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
	open.value = true
	loading.value = true
	try {
		const { documentation } = await import('virtual:proofing-documentation')
		const german = getLanguage().startsWith('de')
		const doc = new DOMParser().parseFromString(documentation[german ? 'de' : 'en'].user, 'text/html')
		const heading = [...doc.querySelectorAll('h2, h3')].find(item => item.textContent?.trim() === headings[props.topic][german ? 1 : 0])
		const parts: string[] = []
		for (let element = heading?.nextElementSibling; element && element.tagName !== 'H2' && (heading?.tagName !== 'H3' || element.tagName !== 'H3'); element = element.nextElementSibling) {
			parts.push(element.outerHTML)
		}
		excerpt.value = parts.join('')
	} catch {
		excerpt.value = ''
	} finally {
		loading.value = false
	}
}

async function close() {
	open.value = false
	await nextTick()
	returnFocus?.focus()
}
</script>

<template>
	<NcButton class="studio-help-button"
		variant="tertiary"
		:aria-label="label"
		:title="label"
		@click="show">
		<template #icon>
			<HelpCircleOutlineIcon :size="20" />
		</template>
	</NcButton>
	<NcDialog v-if="open"
		:open="true"
		:name="label"
		@update:open="value => { if (!value) close() }">
		<article v-if="excerpt" v-html="excerpt" />
		<p v-else role="status">
			{{ loading ? t('proofing_gallery', 'Loading…') : t('proofing_gallery', 'This help topic could not be loaded.') }}
		</p>
	</NcDialog>
</template>
