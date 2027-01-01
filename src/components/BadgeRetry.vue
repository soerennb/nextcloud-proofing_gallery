<script setup lang="ts">
import { t } from '../l10n.ts'
defineEmits<{ retry: [] }>()
</script>

<template>
	<p class="badge-retry" role="status">
		{{ t('proofing_gallery', 'Comment counts unavailable.') }}
		<button type="button" @click="$emit('retry')">
			{{ t('proofing_gallery', 'Retry') }}
		</button>
	</p>
</template>

<style scoped>
.badge-retry { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; font-size: 14px; }

.badge-retry button { min-height: 44px; padding: 0 8px; background: transparent; color: inherit; text-decoration: underline; }
</style>
