<script setup lang="ts">
import { computed } from 'vue'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import { t } from '../l10n.ts'
import { formatDateTime } from '../domain/dateFormat.ts'
import type { AdminSettingsState } from '../types/adminSettings.ts'

type Health = AdminSettingsState['health']
const props = defineProps<{ health: Health }>()
const emit = defineEmits<{ guide: [] }>()

function cleanupMessage(cleanup: Health['cleanup']) {
	const attempt = formatDateTime(cleanup.lastAttemptAt)
	switch (cleanup.state) {
		case 'healthy': return t('proofing_gallery', 'Last successful cleanup on {date}', { date: formatDateTime(cleanup.lastSuccessAt) })
		case 'failed': return t('proofing_gallery', 'Cleanup failed on {date}. Check the Nextcloud log.', { date: attempt })
		case 'stale': return t('proofing_gallery', 'Cleanup is overdue. Check the Nextcloud background jobs.')
		default: return t('proofing_gallery', 'Cleanup has not run yet. Check the Nextcloud background jobs.')
	}
}

function queueMessage(queue: Health['integrations']['outbox']) {
	const parts = [t('proofing_gallery', '{count} pending events', { count: queue.pending })]
	if (queue.oldestCreatedAt) parts.push(t('proofing_gallery', 'Oldest event from {date}', { date: formatDateTime(queue.oldestCreatedAt) }))
	if (queue.retrying) parts.push(t('proofing_gallery', '{count} awaiting retry', { count: queue.retrying }))
	if (queue.dead) parts.push(t('proofing_gallery', '{count} failed permanently', { count: queue.dead }))
	return parts.join(' · ')
}

const queueLabel = t('proofing_gallery', 'Integration queue')
const checks = computed(() => {
	const { cleanup, integrations: { outbox }, mediaIndex, mediaCounts, captureMetadata, retention, backlogs } = props.health
	const rows: Array<{ label: string; warning: boolean; text: string; guide?: boolean; help?: string }> = [
		{ label: t('proofing_gallery', 'Background cleanup'), warning: cleanup.state !== 'healthy', text: cleanupMessage(cleanup) },
		{ label: queueLabel, warning: outbox.retrying > 0 || outbox.dead > 0, text: queueMessage(outbox), guide: true },
		{ label: t('proofing_gallery', 'Media indexing'), warning: mediaIndex.stalled > 0, text: mediaIndex.stalled > 0 ? t('proofing_gallery', '{count} stalled scans', { count: mediaIndex.stalled }) : t('proofing_gallery', '{count} scans running', { count: mediaIndex.running }), help: t('proofing_gallery', 'New photos may be missing from search and filters. Check that the Nextcloud background jobs run.') },
		{ label: t('proofing_gallery', 'Capture date indexing'), warning: (captureMetadata?.failed ?? 0) > 0, text: t('proofing_gallery', '{ready} ready · {pending} pending · {failed} failed', captureMetadata ?? { ready: 0, pending: 0, failed: 0 }), help: t('proofing_gallery', 'Failed photos have no capture date, so sorting by date can be wrong. Rebuild the media index of the gallery to try again.'), guide: true },
		{ label: t('proofing_gallery', 'Retention handoff'), warning: retention.failed > 0, text: t('proofing_gallery', '{assigned} folders tagged · {failed} failed', retention) },
		{ label: t('proofing_gallery', 'Lifecycle backlogs'), warning: backlogs.purges.due > 0, text: t('proofing_gallery', '{purges} purges due · {lifecycle} lifecycle actions · {guests} expired guests · {folders} scan folders', { purges: backlogs.purges.due, lifecycle: backlogs.lifecycleDue, guests: backlogs.expiredGuests, folders: backlogs.mediaFolders }) },
	]
	if (mediaCounts) {
		const { ready = 0, pending = 0, updating = 0, error = 0, stalled = 0 } = mediaCounts
		const text = t('proofing_gallery', '{ready} ready · {pending} pending · {failed} failed', { ready, pending: pending + updating, failed: error })
		rows.push({
			label: t('proofing_gallery', 'Media counting'),
			warning: error + stalled > 0,
			guide: true,
			help: t('proofing_gallery', 'Galleries may show missing or old photo counts. Counting starts again on its own with the background jobs. If the number stays the same, check the Nextcloud log.'),
			text: stalled ? text + ' · ' + t('proofing_gallery', '{count} stalled scans', { count: stalled }) : text,
		})
	}
	return rows.sort((a, b) => Number(b.warning) - Number(a.warning))
})
</script>

<template>
	<div class="admin-health">
		<template v-for="check in checks" :key="check.label">
			<NcNoteCard v-if="check.warning" type="warning">
				<strong>{{ check.label }}</strong>
				<p>{{ check.text }}</p>
				<p v-if="check.help">
					{{ check.help }}
				</p>
				<button v-if="check.guide" type="button" @click="emit('guide')">
					{{ t('proofing_gallery', 'Administrator guide') }}
				</button>
			</NcNoteCard>
			<div v-else class="admin-health__row">
				<strong>{{ check.label }}</strong>
				<span>{{ check.text }}</span>
				<button v-if="check.label === queueLabel && health.integrations.outbox.pending" type="button" @click="emit('guide')">
					{{ t('proofing_gallery', 'Administrator guide') }}
				</button>
			</div>
		</template>
	</div>
</template>

<style scoped>
.admin-health__row { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 16px; padding-block: 12px; border-block-end: 1px solid var(--studio-line); }

.admin-health__row strong { flex: 0 0 14rem; }

.admin-health__row span { flex: 1 1 16rem; color: var(--studio-muted); }
</style>
