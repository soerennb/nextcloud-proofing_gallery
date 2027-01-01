<script setup lang="ts" generic="T extends string | number">
import { useId, useTemplateRef } from 'vue'

// One field style for every public dialog and sheet: the label sits above a bordered control with
// the same corners, height and focus ring, whether it is a text field, a message or a choice.
withDefaults(defineProps<{
	label: string
	type?: string
	multiline?: boolean
	rows?: number
	options?: ReadonlyArray<{ value: T; label: string }>
	name?: string
	autocomplete?: string
	inputmode?: 'text' | 'email' | 'numeric'
	maxlength?: number
	min?: number
	max?: number
	required?: boolean
	error?: string
}>(), { type: 'text', rows: 3, options: undefined, name: undefined, autocomplete: undefined, inputmode: undefined, maxlength: undefined, min: undefined, max: undefined, error: undefined })
const model = defineModel<T>({ required: true })
const emit = defineEmits<{ change: [] }>()
const errorId = useId()
const control = useTemplateRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('control')

defineExpose({ focus: () => control.value?.focus() })
</script>

<template>
	<label class="public-field">
		<span class="public-field__label">{{ label }}</span>
		<select v-if="options"
			ref="control"
			v-model="model"
			class="public-field__control"
			:name="name"
			@change="emit('change')">
			<option v-for="option in options" :key="option.value" :value="option.value">{{ option.label }}</option>
		</select>
		<textarea v-else-if="multiline"
			ref="control"
			v-model="model"
			class="public-field__control public-field__control--multiline"
			:name="name"
			:rows="rows"
			:maxlength="maxlength"
			:required="required"
			:aria-invalid="error ? 'true' : undefined"
			:aria-describedby="error ? errorId : undefined" />
		<input v-else
			ref="control"
			v-model="model"
			class="public-field__control"
			:type="type"
			:name="name"
			:autocomplete="autocomplete"
			:inputmode="inputmode"
			:maxlength="maxlength"
			:min="min"
			:max="max"
			:required="required"
			:aria-invalid="error ? 'true' : undefined"
			:aria-describedby="error ? errorId : undefined">
		<span v-if="error" :id="errorId" class="public-field__error">{{ error }}</span>
	</label>
</template>

<style scoped>
.public-field { display: grid; gap: 7px; color: var(--proofing-overlay-text, var(--gallery-text, var(--ion-text-color))); font-size: 13px; font-weight: 700; }

.public-field__control { box-sizing: border-box; width: 100%; min-height: 48px; margin: 0; padding: 0 14px; border: 1px solid var(--proofing-overlay-field-border, color-mix(in srgb, currentcolor 24%, transparent)); border-radius: 12px; outline: none; background-color: var(--proofing-overlay-field, transparent); box-shadow: none; color: var(--proofing-overlay-text, var(--gallery-text, var(--ion-text-color))); font: inherit; font-size: 15px; font-weight: 400; transition: border-color 120ms ease, box-shadow 120ms ease; }

.public-field__control--multiline { min-height: 96px; padding-block: 12px; line-height: 1.45; resize: vertical; }

select.public-field__control { padding-inline-end: 40px; background-image: linear-gradient(45deg, transparent 50%, currentcolor 50%), linear-gradient(135deg, currentcolor 50%, transparent 50%); background-position: calc(100% - 20px) 50%, calc(100% - 15px) 50%; background-repeat: no-repeat; background-size: 5px 5px; appearance: none; cursor: pointer; }

.public-field__control:hover { border-color: color-mix(in srgb, var(--proofing-overlay-text, currentcolor) 38%, var(--proofing-overlay-field-border, transparent)); }

/* Focus is ink, not the accent: the coral accent read like an error next to a real one. */
.public-field__control:focus { border-color: var(--proofing-overlay-text, currentcolor); box-shadow: 0 0 0 3px color-mix(in srgb, var(--proofing-overlay-text, currentcolor) 18%, transparent); }

.public-field__control[aria-invalid='true'] { border-color: color-mix(in srgb, #d93025 72%, var(--gallery-text, currentcolor)); }

.public-field__error { color: color-mix(in srgb, #d93025 72%, var(--gallery-text, currentcolor)); font-size: 13px; font-weight: 600; }

@media (prefers-reduced-motion: reduce) { .public-field__control { transition: none; } }
</style>
