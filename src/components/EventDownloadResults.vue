<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import { computed } from 'vue'
import { t } from '../l10n.ts'
import type { EventDownloadResult } from '../services/eventApi.ts'

const props = defineProps<{ result: EventDownloadResult; busy: boolean }>()
defineEmits<{ retry: [id: number] }>()
const failures = computed(() => props.result.results.filter(item => item.error))
const messages: Record<string, string> = {
	share_missing: t('proofing_gallery', 'The Nextcloud share is missing. Check the recipient link.'),
	share_unavailable: t('proofing_gallery', 'The Nextcloud share could not be loaded.'),
	invalid_policy: t('proofing_gallery', 'Check the permissions saved for this link.'),
	policy_save_failed: t('proofing_gallery', 'The link settings could not be saved.'),
	restore_failed: t('proofing_gallery', 'Restoring the share failed. Check download permissions in Nextcloud before retrying.'),
}
</script>

<template>
	<div class="download-results">
		<p role="status">
			{{ t('proofing_gallery', '{updated} updated · {failed} failed · {skipped} skipped', { updated: result.updated, failed: result.failed, skipped: result.skipped }) }}
		</p>
		<ul v-if="failures.length">
			<li v-for="item in failures" :key="item.linkId">
				<strong>{{ item.name }} #{{ item.linkId }}</strong>
				<span>{{ messages[item.error!] ?? t('proofing_gallery', 'The Nextcloud share could not be updated.') }}</span>
				<NcButton :disabled="busy" @click="$emit('retry', item.linkId)">
					{{ t('proofing_gallery', 'Retry') }}
				</NcButton>
			</li>
		</ul>
	</div>
</template>

<style scoped>
.download-results {
	overflow-wrap: anywhere;
}

.download-results li {
	display: grid;
	gap: 6px;
	justify-items: start;
	padding-block: 10px;
	border-block-start: 1px solid var(--color-border);
}
</style>
