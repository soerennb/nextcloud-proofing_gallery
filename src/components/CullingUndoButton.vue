<script setup lang="ts">
import NcButton from '@nextcloud/vue/components/NcButton'
import UndoIcon from 'vue-material-design-icons/Undo.vue'

import { t } from '../l10n.ts'

// An icon keeps the culling toolbar quiet; the tooltip and description say what will be taken back.
defineProps<{ step?: string; title: string; disabled: boolean }>()
const emit = defineEmits<{ undo: [] }>()
</script>

<template>
	<NcButton variant="tertiary"
		:disabled="disabled"
		:aria-label="t('proofing_gallery', 'Undo')"
		:aria-description="step"
		:title="title"
		aria-keyshortcuts="Control+Z Meta+Z"
		@click="emit('undo')">
		<template #icon>
			<UndoIcon :size="20" />
		</template>
	</NcButton>
</template>
