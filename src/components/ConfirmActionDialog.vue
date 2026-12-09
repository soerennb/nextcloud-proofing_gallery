<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { computed, ref } from 'vue'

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
let settled = false

function finish(result: boolean | string | null) {
	if (settled) return
	settled = true
	emit('close', result)
}

function confirm() {
	if (!canConfirm.value) return
	finish(asksForInput.value ? value.value.trim() : true)
}

function cancel() {
	finish(asksForInput.value ? null : false)
}
</script>

<template>
	<NcDialog
		:open="true"
		:name="name"
		size="small"
		is-form
		@submit="confirm"
		@update:open="open => { if (!open) cancel() }">
		<!-- NcModal ignores Escape while a text field has focus, so the dialog handles it itself. -->
		<div class="confirm-action" @keydown.esc.prevent="cancel">
			<p v-if="message" class="confirm-action__message">
				{{ message }}
			</p>
			<ul v-if="details.length" class="confirm-action__details">
				<li v-for="detail in details" :key="detail">
					{{ detail }}
				</li>
			</ul>
			<NcTextField
				v-if="asksForInput"
				v-model="value"
				:label="inputLabel"
				:placeholder="inputPlaceholder || undefined"
				autofocus />
		</div>
		<template #actions>
			<NcButton variant="tertiary" @click="cancel">
				{{ cancelLabel || t('proofing_gallery', 'Cancel') }}
			</NcButton>
			<NcButton :variant="destructive ? 'error' : 'primary'" type="submit" :disabled="!canConfirm">
				{{ confirmLabel }}
			</NcButton>
		</template>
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
