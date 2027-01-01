<script setup lang="ts">
import { n, t } from '../l10n.ts'

defineProps<{ failures: Array<{ file: File; message: string }>; retryable: number; total: number; known: number; declined: number }>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
	<div v-if="failures.length || known || declined" class="upload-result">
		<div v-if="failures.length" role="alert">
			<strong>{{ t('proofing_gallery', '{failed} of {total} files not sent', { failed: failures.length, total }) }}</strong>
			<ul>
				<li v-for="failure in failures" :key="`${failure.file.name}:${failure.file.size}`">
					<b>{{ failure.file.name }}</b> {{ failure.message }}
				</li>
			</ul>
			<button v-if="retryable" type="button" @click="emit('retry')">
				{{ t('proofing_gallery', 'Try again') }}
			</button>
		</div>
		<p v-if="known" role="status">
			{{ n('proofing_gallery', '%n file had already arrived.', '%n files had already arrived.', known) }}
		</p>
		<p v-if="declined" role="status">
			{{ n('proofing_gallery', 'The photographer declined %n of these files earlier, so it was not sent again.', 'The photographer declined %n of these files earlier, so they were not sent again.', declined) }}
		</p>
	</div>
</template>

<style scoped>
/* The floating bar lets clicks through to the photos; this card takes them back. */
.upload-result { display: grid; box-sizing: border-box; gap: 6px; width: min(100%, 720px); margin-bottom: 8px; padding: 14px 18px; border: 1px solid var(--gallery-border); border-radius: 18px; background: var(--gallery-surface); box-shadow: 0 12px 36px rgb(20 16 10 / 18%); color: var(--gallery-text); font-family: "Geist Variable", sans-serif; font-size: 13px; line-height: 1.4; pointer-events: auto; }

.upload-result strong { color: color-mix(in srgb, #d93025 72%, var(--gallery-text, currentcolor)); font-size: 14px; }

.upload-result ul { max-height: 30vh; margin: 4px 0 8px; padding: 0; overflow-y: auto; list-style: none; }

.upload-result li { overflow-wrap: anywhere; }

.upload-result p { margin: 0; }

.upload-result button { min-height: 44px; padding: 0 18px; border: 1px solid currentcolor; border-radius: 999px; background: transparent; color: inherit; cursor: pointer; font: inherit; font-weight: 700; }
</style>
