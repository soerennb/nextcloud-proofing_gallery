<script setup lang="ts">
import { t } from '../l10n.ts'
import ArrowLeftIcon from 'vue-material-design-icons/ArrowLeft.vue'

defineProps<{ title: string; loading: boolean; indexNotice?: string; progress: { percent: number; reviewed: number }; count: number }>()
const emit = defineEmits<{ exit: [] }>()
</script>

<template>
	<header class="culling-header">
		<div class="culling-header__identity">
			<button type="button"
				class="culling-back"
				:aria-label="t('proofing_gallery', 'Back to photos')"
				@click="emit('exit')">
				<ArrowLeftIcon :size="20" />
			</button>
			<div>
				<h2 id="culling-title">
					{{ title }}
				</h2>
			</div>
		</div>
		<div v-if="indexNotice" class="culling-progress" role="status">
			<span>{{ indexNotice }}</span>
		</div>
		<div v-else-if="!loading" class="culling-progress">
			<strong aria-hidden="true">{{ progress.percent }}%</strong><span>{{ t('proofing_gallery', '{reviewed} of {count} reviewed', { reviewed: progress.reviewed, count }) }}</span>
			<i aria-hidden="true" :style="{ '--progress': `${progress.percent}%` }" />
		</div>
	</header>
</template>
