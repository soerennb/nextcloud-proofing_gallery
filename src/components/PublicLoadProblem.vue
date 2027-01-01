<script setup lang="ts">
import { t } from '../l10n.ts'

defineProps<{ linkEnded: boolean; rateLimited: boolean }>()
const emit = defineEmits<{ retry: [] }>()
// Reloading leads to the server's own page for the reason: password form or "no longer available".
function reload() { window.location.reload() }
</script>

<template>
	<div class="public-gallery__message" role="alert">
		<h2>{{ linkEnded ? t('proofing_gallery', 'This gallery is no longer open here') : t('proofing_gallery', 'The gallery could not be loaded') }}</h2>
		<p v-if="linkEnded">
			{{ t('proofing_gallery', 'The link was changed or ended, or the password must be entered again. Reload the page to continue.') }}
		</p>
		<p v-else-if="rateLimited">
			{{ t('proofing_gallery', 'Many people are viewing this gallery from your network right now. Wait a minute, then try again.') }}
		</p>
		<button type="button" @click="linkEnded ? reload() : emit('retry')">
			{{ linkEnded ? t('proofing_gallery', 'Reload page') : t('proofing_gallery', 'Try again') }}
		</button>
	</div>
</template>
