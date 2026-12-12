<script setup lang="ts">
/**
 * A Nextcloud text field with the Studio's one label pattern: the label sits above the field, never inside it.
 * Everything else (v-model, type, error, helper text, events) passes straight through to the Nextcloud field.
 */
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { defineAsyncComponent, useId } from 'vue'

// Only a few forms need several lines, so the text area loads when one of them opens.
const NcTextArea = defineAsyncComponent(() => import('@nextcloud/vue/components/NcTextArea'))

defineOptions({ inheritAttrs: false })
const props = defineProps<{ label: string; id?: string; multiline?: boolean }>()
const fallbackId = useId()
</script>

<template>
	<div class="studio-field">
		<label class="studio-field__label" :for="props.id ?? fallbackId">{{ label }}</label>
		<component :is="multiline ? NcTextArea : NcTextField"
			v-bind="$attrs"
			:id="props.id ?? fallbackId"
			:label="label"
			label-outside />
	</div>
</template>
