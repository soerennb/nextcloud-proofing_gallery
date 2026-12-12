<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import CheckAllIcon from 'vue-material-design-icons/CheckAll.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import { n, t } from '../l10n.ts'

defineProps<{ count: number; archived: boolean; canDelete: boolean; busy: boolean }>()
const emit = defineEmits<{ 'select-all': []; clear: []; delete: []; 'archive-or-restore': [] }>()
</script>

<template>
	<!-- On phones the count and Clear share the first row and the two actions the second, instead of one row each. -->
	<div class="bulk-bar"
		role="region"
		:aria-label="t('proofing_gallery', 'Selected galleries')">
		<strong>{{ n('proofing_gallery', '%n gallery selected', '%n galleries selected', count) }}</strong>
		<NcButton class="bulk-bar__compact"
			variant="tertiary"
			:aria-label="t('proofing_gallery', 'Select all shown')"
			@click="emit('select-all')">
			<template #icon>
				<CheckAllIcon :size="20" />
			</template>
			<span class="bulk-bar__label">{{ t('proofing_gallery', 'Select all shown') }}</span>
		</NcButton>
		<NcButton class="bulk-bar__compact"
			variant="tertiary"
			:aria-label="t('proofing_gallery', 'Clear selection')"
			@click="emit('clear')">
			<template #icon>
				<CloseIcon :size="20" />
			</template>
			<span class="bulk-bar__label">{{ t('proofing_gallery', 'Clear selection') }}</span>
		</NcButton>
		<NcButton v-if="archived"
			class="bulk-bar__action"
			variant="error"
			:aria-label="t('proofing_gallery', 'Delete permanently…')"
			:disabled="!canDelete"
			@click="emit('delete')">
			<span class="bulk-bar__wide">{{ t('proofing_gallery', 'Delete permanently…') }}</span>
			<span class="bulk-bar__narrow" aria-hidden="true">{{ t('proofing_gallery', 'Delete…') }}</span>
		</NcButton>
		<NcButton class="bulk-bar__action"
			:variant="archived ? 'primary' : 'secondary'"
			:disabled="busy"
			@click="emit('archive-or-restore')">
			{{ archived ? t('proofing_gallery', 'Restore selected') : t('proofing_gallery', 'Archive selected') }}
		</NcButton>
	</div>
</template>

<style scoped>
.bulk-bar {
	position: sticky;
	z-index: 15;
	bottom: 12px;
	display: flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 6px 10px;
	margin: 16px auto 0;
	padding: 8px 10px 8px 18px;
	border: 1px solid var(--studio-line-strong, var(--color-border-maxcontrast));
	border-radius: 14px;
	background: var(--studio-surface, var(--color-main-background));
	box-shadow: var(--studio-shadow, 0 8px 24px rgb(0 0 0 / 12%));
}

.bulk-bar strong {
	margin-inline-end: auto;
	font-variant-numeric: tabular-nums;
}

.bulk-bar__compact :deep(.button-vue__icon),
.bulk-bar__narrow { display: none; }

@media (max-width: 520px) {
	.bulk-bar { padding: 8px 10px 8px 14px; }
	.bulk-bar__compact :deep(.button-vue__icon) { display: flex; }
	.bulk-bar__label { position: absolute; overflow: hidden; width: 1px; height: 1px; clip-path: inset(50%); white-space: nowrap; }
	.bulk-bar__action { flex: 1 1 calc(50% - 5px); }
	.bulk-bar__wide { display: none; }
	.bulk-bar__narrow { display: inline; }
}
</style>
