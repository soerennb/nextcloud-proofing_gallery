<script setup lang="ts">
import { t } from '../l10n.ts'

// Saving, a short "Saved" after a real save, or a retry for the change that failed.
defineProps<{ saving: boolean; failed: boolean; recentlySaved: boolean }>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
	<span class="culling-save" role="status">
		<template v-if="saving">{{ t('proofing_gallery', 'Saving…') }}</template>
		<button v-else-if="failed"
			type="button"
			class="culling-save__retry"
			@click="emit('retry')">
			{{ t('proofing_gallery', 'Not saved · Try again') }}
		</button>
		<template v-else-if="recentlySaved">{{ t('proofing_gallery', 'Saved') }}</template>
	</span>
</template>
