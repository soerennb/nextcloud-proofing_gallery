<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcEmptyContent from '@nextcloud/vue/components/NcEmptyContent'

defineProps<{ canChoose: boolean }>()
const emit = defineEmits<{ choose: [] }>()
</script>

<template>
	<section class="settings-section source-missing-notice">
		<NcEmptyContent :name="t('proofing_gallery', 'The source folder is missing')"
			:description="t('proofing_gallery', 'It was moved or deleted in Files. Choose another folder to show photos and let clients open the gallery again.')">
			<template #action>
				<NcButton v-if="canChoose" variant="primary" @click="emit('choose')">
					{{ t('proofing_gallery', 'Choose another folder') }}
				</NcButton>
			</template>
		</NcEmptyContent>
	</section>
</template>
