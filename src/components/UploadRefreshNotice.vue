<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import { t } from '../l10n.ts'

defineProps<{ busy: boolean }>()
defineEmits<{ refresh: [] }>()
</script>

<template>
	<div class="upload-refresh-notice" role="status">
		<span>{{ t('proofing_gallery', 'The view could not be refreshed. Uploaded files are saved.') }}</span>
		<NcButton :disabled="busy" @click="$emit('refresh')">
			{{ t('proofing_gallery', 'Refresh view') }}
		</NcButton>
	</div>
</template>

<style scoped>
.upload-refresh-notice {
	display: flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
	padding: 12px;
	border-inline-start: 3px solid var(--color-warning);
	background: var(--color-background-hover);
}
</style>
