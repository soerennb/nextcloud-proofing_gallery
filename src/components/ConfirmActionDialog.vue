<script setup lang="ts">
import StudioTextField from './StudioTextField.vue'
import { t } from '../l10n.ts'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import { computed, onMounted, ref } from 'vue'

/**
 * One in-app dialog for confirmations and short text input, so risky actions
 * keep the studio's own language instead of falling back to browser prompts.
 * Resolves `true`/`false` for confirmations and the entered text or `null`.
 */
const props = withDefaults(defineProps<{
	name: string
	message?: string
	details?: string[]
	confirmLabel: string
	cancelLabel?: string
	destructive?: boolean
	inputLabel?: string
	inputValue?: string
	inputPlaceholder?: string
	allowEmpty?: boolean
}>(), {
	message: '',
	details: () => [],
	cancelLabel: '',
	destructive: false,
	inputLabel: '',
	inputValue: '',
	inputPlaceholder: '',
	allowEmpty: false,
})

const emit = defineEmits<{ close: [result: boolean | string | null] }>()
const value = ref(props.inputValue)
const asksForInput = computed(() => props.inputLabel !== '')
const canConfirm = computed(() => !asksForInput.value || props.allowEmpty || value.value.trim() !== '')
const content = ref<HTMLElement>()
const buttons = computed(() => [
	{ label: props.cancelLabel || t('proofing_gallery', 'Cancel') },
	{
		label: props.confirmLabel,
		variant: props.destructive ? 'error' as const : 'primary' as const,
		type: 'submit' as const,
		disabled: !canConfirm.value,
		callback: () => canConfirm.value && (asksForInput.value ? value.value.trim() : true),
	},
])

function cancelButton() {
	return content.value?.closest('form')?.querySelector<HTMLButtonElement>('.dialog__actions button')
}

onMounted(() => {
	if (!asksForInput.value) cancelButton()?.focus()
})

// NcDialog hides the modal and deactivates its focus trap before update:open.
// Unmounting from the submit event races the modal's enter transition.
let result: boolean | string | null = asksForInput.value ? null : false
function closing(answer: unknown) {
	if (answer === true || typeof answer === 'string') result = answer
}
</script>

<template>
	<NcDialog
		:open="true"
		:name="name"
		size="small"
		is-form
		:buttons="buttons"
		@closing="closing"
		@update:open="open => { if (!open) emit('close', result) }">
		<!-- NcModal ignores Escape while a text field has focus, so the dialog handles it itself. -->
		<div ref="content" class="confirm-action" @keydown.esc.stop.prevent="cancelButton()?.click()">
			<p v-if="message" class="confirm-action__message">
				{{ message }}
			</p>
			<ul v-if="details.length" class="confirm-action__details">
				<li v-for="detail in details" :key="detail">
					{{ detail }}
				</li>
			</ul>
			<StudioTextField v-if="asksForInput"
				v-model="value"
				:label="inputLabel"
				:placeholder="inputPlaceholder || undefined"
				autofocus />
		</div>
	</NcDialog>
</template>

<style scoped>
.confirm-action {
	display: grid;
	gap: 12px;
	padding-block-end: 4px;
}

.confirm-action__message {
	margin: 0;
	max-width: 60ch;
}

.confirm-action__details {
	margin: 0;
	padding-inline-start: 20px;
	color: var(--color-text-maxcontrast);
	list-style: disc;
}
</style>
