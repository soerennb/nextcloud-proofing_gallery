<script setup lang="ts" generic="T extends string | number">
import type { Component } from 'vue'

/**
 * A short set of mutually exclusive choices shown side by side. Native radio
 * inputs keep keyboard and screen-reader behaviour; an option may carry an icon
 * or a font sample so the choice shows what it does.
 */
export interface SegmentedOption<V> { value: V; label: string; icon?: Component; fontFamily?: string }

defineProps<{ label: string; name: string; options: SegmentedOption<T>[]; hideLabel?: boolean }>()
const model = defineModel<T>({ required: true })
</script>

<template>
	<fieldset class="studio-segmented">
		<legend class="studio-field__label" :class="{ 'studio-segmented__hidden-label': hideLabel }">
			{{ label }}
		</legend>
		<div class="studio-segmented__track">
			<label v-for="option in options"
				:key="String(option.value)"
				class="studio-segmented__option"
				:class="{ 'studio-segmented__option--active': model === option.value }">
				<input v-model="model"
					type="radio"
					:name="name"
					:value="option.value">
				<component :is="option.icon"
					v-if="option.icon"
					:size="18"
					aria-hidden="true" />
				<span :style="option.fontFamily ? { fontFamily: option.fontFamily } : undefined">{{ option.label }}</span>
			</label>
		</div>
	</fieldset>
</template>

<style scoped>
.studio-segmented { display: grid; min-width: 0; gap: 7px; margin: 0; padding: 0; border: 0; }

.studio-segmented legend { margin-bottom: 7px; padding: 0; }

.studio-segmented legend.studio-segmented__hidden-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

.studio-segmented__track { display: flex; flex-wrap: wrap; gap: 2px; padding: 3px; border-radius: 10px; background: var(--studio-surface-raised); }

.studio-segmented__option { position: relative; display: inline-flex; min-width: 0; min-height: 36px; flex: 1 1 0; align-items: center; justify-content: center; gap: 6px; padding: 4px 10px; border-radius: 8px; color: var(--studio-muted); font-size: 13px; font-weight: 650; line-height: 1.2; text-align: center; cursor: pointer; transition: background 140ms ease, color 140ms ease; }

.studio-segmented__option:hover { color: var(--studio-ink); }

.studio-segmented__option--active { background: var(--studio-surface); box-shadow: var(--studio-control-shadow), 0 0 0 1px var(--studio-line); color: var(--studio-ink); }

.studio-segmented__option input { position: absolute; width: 1px; height: 1px; margin: 0; opacity: 0; pointer-events: none; }

.studio-segmented__option:has(input:focus-visible) { outline: 2px solid var(--studio-accent); outline-offset: 1px; }

@media (prefers-reduced-motion: reduce) { .studio-segmented__option { transition: none; } }
</style>
