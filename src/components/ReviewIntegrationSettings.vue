<script setup lang="ts">
import { t } from '@nextcloud/l10n'
import { onMounted } from 'vue'

import { useReviewIntegrationTargets } from '../composables/useReviewIntegrationTargets.ts'

const props = defineProps<{ galleryId: number }>()
const { integrations, deckBoards, calendar, board, stack, stacks, load } = useReviewIntegrationTargets(() => props.galleryId)

onMounted(load)
</script>

<template>
	<section class="settings-section review-integrations">
		<div class="section-heading">
			<h2>{{ t('proofing_gallery', 'Review follow-up') }}</h2>
			<p>{{ t('proofing_gallery', 'Where review rounds send deadlines and cards. Each round then offers them in its ⋯ menu.') }}</p>
		</div>
		<p v-if="!integrations" role="status">
			{{ t('proofing_gallery', 'Loading…') }}
		</p>
		<p v-else-if="!integrations.calendar.available && !integrations.deck.available && !integrations.talk.available" class="studio-field__help">
			{{ t('proofing_gallery', 'Install Calendar, Deck or Talk to follow up review rounds there.') }}
		</p>
		<div v-else class="review-integrations__grid">
			<label v-if="integrations.calendar.available" class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Calendar for deadlines') }}</span>
				<select v-model="calendar" name="reviewCalendar">
					<option v-for="item in integrations.calendar.items" :key="item.uri" :value="item.uri">{{ item.name }}</option>
				</select>
			</label>
			<label v-if="integrations.deck.available" class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Deck board') }}</span>
				<select v-model="board" name="reviewDeckBoard">
					<option v-for="item in deckBoards" :key="item.id" :value="item.id">{{ item.title }}</option>
				</select>
			</label>
			<label v-if="integrations.deck.available" class="studio-field">
				<span class="studio-field__label">{{ t('proofing_gallery', 'Deck stack') }}</span>
				<select v-model="stack" name="reviewDeckStack">
					<option v-for="item in stacks" :key="item.id" :value="item.id">{{ item.title }}</option>
				</select>
			</label>
			<p v-if="integrations.talk.available" class="studio-field__help">
				{{ t('proofing_gallery', 'Talk is available: each round can open a private room with the client.') }}
			</p>
		</div>
	</section>
</template>

<style scoped>
.review-integrations { display: grid; gap: 16px; }

.review-integrations__grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px 20px; }

.review-integrations__grid > p { grid-column: 1 / -1; }

.review-integrations select { width: 100%; min-height: 40px; padding: 0 10px; border: 1px solid var(--studio-line-strong); border-radius: 10px; background: var(--studio-surface); color: var(--studio-ink); }
</style>
