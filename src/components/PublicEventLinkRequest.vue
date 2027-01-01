<script setup lang="ts">
import { generateUrl } from '@nextcloud/router'
import { nextTick, ref, useId, useTemplateRef } from 'vue'

import { t } from '../l10n.ts'

const props = defineProps<{ token: string }>()

const id = useId()
const email = ref('')
const answer = useTemplateRef<HTMLElement>('answer')
const state = ref<'idle' | 'sending' | 'sent' | 'invalid' | 'limited' | 'failed'>('idle')

// The answer is the same whether or not the address was invited, so the page never reveals who is on the guest list.
async function submit() {
	if (state.value === 'sending') return
	state.value = 'sending'
	try {
		const response = await fetch(generateUrl(`/apps/proofing_gallery/public/${props.token}/event-link-request`), {
			method: 'POST',
			credentials: 'same-origin',
			headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
			body: JSON.stringify({ email: email.value.trim() }),
		})
		state.value = response.ok ? 'sent' : response.status === 422 ? 'invalid' : response.status === 429 ? 'limited' : 'failed'
		if (response.ok) { await nextTick(); answer.value?.focus() }
	} catch {
		state.value = 'failed'
	}
}
</script>

<template>
	<p v-if="state === 'sent'"
		ref="answer"
		tabindex="-1"
		class="event-link-request__done"
		role="status">
		{{ t('proofing_gallery', 'If this address received a personal link for this event, it is on its way again. It can take a few minutes; please check your spam folder as well. Within an hour, the link is sent only once.') }}
	</p>
	<form v-else class="event-link-request" @submit.prevent="submit">
		<label :for="id">{{ t('proofing_gallery', 'Send my personal link again') }}</label>
		<div class="event-link-request__row">
			<input :id="id"
				v-model="email"
				type="email"
				autocomplete="email"
				required
				maxlength="254"
				:placeholder="t('proofing_gallery', 'Email address')"
				:aria-invalid="state === 'invalid' || undefined"
				:aria-describedby="`${id}-message`">
			<button type="submit" :disabled="state === 'sending'">
				{{ t('proofing_gallery', 'Send link') }}
			</button>
		</div>
		<p :id="`${id}-message`" class="event-link-request__message" role="status">
			<template v-if="state === 'invalid'">
				{{ t('proofing_gallery', 'Please enter a valid email address.') }}
			</template>
			<template v-else-if="state === 'limited'">
				{{ t('proofing_gallery', 'Too many requests from your network. Please try again in an hour.') }}
			</template>
			<template v-else-if="state === 'failed'">
				{{ t('proofing_gallery', 'Your request could not be sent. Please try again later.') }}
			</template>
		</p>
	</form>
</template>

<style scoped>
.event-link-request { display: grid; gap: 8px; width: min(100%, 420px); margin: 16px auto 0; text-align: start; }

.event-link-request label { font-weight: 600; }

.event-link-request__row { display: flex; flex-wrap: wrap; gap: 8px; }

.event-link-request input { flex: 1 1 200px; min-width: 0; min-height: 44px; padding: 0 12px; border: 1px solid var(--gallery-border, currentcolor); border-radius: 6px; background: var(--gallery-surface, transparent); color: inherit; font: inherit; font-size: 16px; }

.event-link-request button { min-height: 44px; }

.event-link-request input[aria-invalid] { border-color: #c62828; }

.event-link-request button:disabled { opacity: 0.6; cursor: progress; }

.event-link-request input:focus-visible,
.event-link-request button:focus-visible { outline: 2px solid var(--gallery-accent, currentcolor); outline-offset: 2px; }

.event-link-request__message { min-height: 1.4em; margin: 0; font-size: 0.9em; }

.event-link-request__message { color: color-mix(in srgb, #d93025 72%, var(--gallery-text, currentcolor)); }

.event-link-request__message:empty { display: none; }

.event-link-request__done { max-width: 420px; margin: 16px auto 0; font-weight: 600; }
</style>
