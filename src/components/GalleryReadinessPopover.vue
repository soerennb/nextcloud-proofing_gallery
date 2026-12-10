<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import AlertCircleIcon from 'vue-material-design-icons/AlertCircle.vue'
import ArrowRightIcon from 'vue-material-design-icons/ArrowRight.vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CheckboxBlankCircleOutlineIcon from 'vue-material-design-icons/CheckboxBlankCircleOutline.vue'

import { useDismissibleDetails } from '../composables/useDismissibleDetails.ts'

export interface ReadinessItem { label: string; state: string; fix?: () => void }

defineProps<{ items: ReadinessItem[]; status: string; ready: boolean; failed: boolean; loaded: boolean }>()
const emit = defineEmits<{ retry: [] }>()
const popover = useDismissibleDetails()

/**
 * A blocker is a way to its fix: close the popover, then go where the problem is solved.
 *
 * @param item The open readiness check to solve.
 */
function solve(item: ReadinessItem) {
	if (popover.value) popover.value.open = false
	item.fix?.()
}
</script>

<template>
	<details ref="popover" class="readiness-popover">
		<summary>
			<span :class="{ ready }" aria-hidden="true">
				<CheckIcon v-if="ready" :size="14" />
				<AlertCircleIcon v-else :size="14" />
			</span>
			{{ status }}
		</summary>
		<div class="readiness-popover__panel">
			<header><strong>{{ t('proofing_gallery', 'Publishing readiness') }}</strong></header>
			<NcButton v-if="failed" @click="emit('retry')">
				{{ t('proofing_gallery', 'Try again') }}
			</NcButton>
			<ul v-else-if="loaded">
				<li v-for="item in items" :key="item.label" :class="{ ready: item.state === 'ready' }">
					<CheckIcon v-if="item.state === 'ready'" aria-hidden="true" :size="14" />
					<AlertCircleIcon v-else-if="item.state === 'warning'" aria-hidden="true" :size="14" />
					<CheckboxBlankCircleOutlineIcon v-else aria-hidden="true" :size="14" />
					<button v-if="item.state !== 'ready' && item.fix"
						type="button"
						class="readiness-popover__fix"
						@click="solve(item)">
						{{ item.label }}<ArrowRightIcon :size="14" aria-hidden="true" />
					</button>
					<template v-else>
						{{ item.label }}
					</template>
				</li>
			</ul>
			<span v-else>{{ status }}</span>
		</div>
	</details>
</template>

<style scoped>
.readiness-popover__fix { display: inline-flex; align-items: center; gap: 6px; min-height: 0; margin: 0; padding: 0; border: 0; background: none; color: var(--studio-accent); font: inherit; font-weight: 600; text-align: start; cursor: pointer; }

.readiness-popover__fix:hover { text-decoration: underline; text-underline-offset: 3px; }
</style>
