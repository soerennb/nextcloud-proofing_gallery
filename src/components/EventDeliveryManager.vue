<script setup lang="ts">
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import { computed, onMounted, ref } from 'vue'

import { createEventRecipients, fetchEventOverview, inviteEventRecipient } from '../services/eventApi.ts'
import type { EventOverview } from '../services/eventApi.ts'
import type { Gallery } from '../types.ts'

const props = defineProps<{ gallery: Gallery }>()
const overview = ref<EventOverview | null>(null)
const loading = ref(true)
const saving = ref(false)
const inviting = ref<number | null>(null)
const sharedRoots = ref<string[]>([])
const privateRoots = ref<string[]>([])
const requirePin = ref(false)
const expiresAt = ref('')
const rows = ref<Array<{ folderPath: string; name: string; email: string; locale: 'de' | 'en' | null; pin: string }>>([])
const showSetup = ref(false)

const availablePrivateFolders = computed(() => overview.value?.folders.filter(folder => !sharedRoots.value.includes(folder.path) && folder.mediaCount > 0) ?? [])
const validRows = computed(() => rows.value.filter(row => privateRoots.value.includes(row.folderPath) && row.name.trim()))

async function load() {
	loading.value = true
	try {
		overview.value = await fetchEventOverview(props.gallery.id)
		if (!sharedRoots.value.length) sharedRoots.value = overview.value.folders.filter(folder => /^(allgemein|common|shared|event)$/i.test(folder.name)).map(folder => folder.path)
		if (!privateRoots.value.length) privateRoots.value = overview.value.folders.filter(folder => folder.mediaCount > 0 && !sharedRoots.value.includes(folder.path)).map(folder => folder.path)
		syncRows()
		if (overview.value.suggested && overview.value.summary.total === 0) showSetup.value = true
	} catch { showError(t('proofing_gallery', 'Event folders could not be inspected.')) } finally { loading.value = false }
}

function syncRows() {
	const current = new Map(rows.value.map(row => [row.folderPath, row]))
	rows.value = privateRoots.value.map(folderPath => current.get(folderPath) ?? { folderPath, name: folderPath.split('/').at(-1) ?? folderPath, email: '', locale: null, pin: '' })
	if (requirePin.value) for (const row of rows.value) if (!row.pin) row.pin = randomPin()
}

function toggleShared(path: string, checked: boolean) {
	sharedRoots.value = checked ? [...sharedRoots.value, path] : sharedRoots.value.filter(root => root !== path)
	if (checked) privateRoots.value = privateRoots.value.filter(root => root !== path)
	syncRows()
}

function togglePrivate(path: string, checked: boolean) {
	privateRoots.value = checked ? [...privateRoots.value, path] : privateRoots.value.filter(root => root !== path)
	if (checked) sharedRoots.value = sharedRoots.value.filter(root => root !== path)
	syncRows()
}

function randomPin(): string {
	const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
	const bytes = crypto.getRandomValues(new Uint8Array(8))
	return [...bytes].map(value => alphabet[value % alphabet.length]).join('')
}

function togglePins() {
	if (requirePin.value) {
		for (const row of rows.value) if (!row.pin) row.pin = randomPin()
	} else {
		for (const row of rows.value) row.pin = ''
	}
}

function parseCsvLine(line: string, separator: string): string[] {
	const cells: string[] = []; let cell = ''; let quoted = false
	for (let index = 0; index < line.length; index++) {
		const character = line[index]
		if (character === '"' && quoted && line[index + 1] === '"') { cell += '"'; index++; continue }
		if (character === '"') { quoted = !quoted; continue }
		if (character === separator && !quoted) { cells.push(cell.trim()); cell = ''; continue }
		cell += character
	}
	cells.push(cell.trim()); return cells
}

async function importCsv(event: Event) {
	const input = event.target as HTMLInputElement; const file = input.files?.[0]; if (!file) return
	const lines = (await file.text()).replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean)
	if (lines.length < 2) { showError(t('proofing_gallery', 'The recipient CSV is empty.')); return }
	const separator = lines[0].includes(';') ? ';' : ','
	const headers = parseCsvLine(lines[0], separator).map(value => value.toLocaleLowerCase())
	const required = ['folder', 'name']; if (required.some(header => !headers.includes(header))) { showError(t('proofing_gallery', 'CSV requires folder and name columns.')); return }
	const imported = new Map(rows.value.map(row => [row.folderPath, row]))
	for (const line of lines.slice(1)) {
		const values = parseCsvLine(line, separator); const value = (key: string) => values[headers.indexOf(key)]?.trim() ?? ''
		const folderPath = value('folder'); if (!folderPath) continue
		const locale = value('locale').toLocaleLowerCase()
		imported.set(folderPath, { folderPath, name: value('name') || folderPath, email: value('email'), locale: locale === 'de' || locale === 'en' ? locale : null, pin: value('pin') })
		if (availablePrivateFolders.value.some(folder => folder.path === folderPath) && !privateRoots.value.includes(folderPath)) privateRoots.value.push(folderPath)
	}
	rows.value = privateRoots.value.map(path => imported.get(path) ?? { folderPath: path, name: path, email: '', locale: null, pin: '' })
	showSuccess(t('proofing_gallery', 'Recipient CSV imported. Review every assignment before publishing.'))
}

async function createDeliveries() {
	if (!validRows.value.length || !window.confirm(t('proofing_gallery', 'Create {count} private client links with the displayed folder assignments?', { count: validRows.value.length }))) return
	saving.value = true
	try {
		const result = await createEventRecipients(props.gallery.id, { sharedRoots: sharedRoots.value, recipients: validRows.value, expiresAt: expiresAt.value || null })
		overview.value = result
		showSuccess(t('proofing_gallery', '{created} event deliveries created; {skipped} existing assignments skipped.', { created: result.created, skipped: result.skipped }))
	} catch (error) {
		const message = typeof error === 'object' && error !== null && 'response' in error ? (error as { response?: { data?: { message?: string } } }).response?.data?.message : null
		showError(message || t('proofing_gallery', 'Event deliveries could not be created.'))
	} finally { saving.value = false }
}

async function invite(recipientId: number) {
	inviting.value = recipientId
	try { overview.value = await inviteEventRecipient(props.gallery.id, recipientId); showSuccess(t('proofing_gallery', 'Invitation sent.')) } catch { showError(t('proofing_gallery', 'Invitation could not be sent.')) } finally { inviting.value = null }
}

onMounted(load)
</script>

<template>
	<section class="event-manager" aria-labelledby="event-delivery-title">
		<header>
			<div>
				<span>{{ t('proofing_gallery', 'VOLUME EVENT') }}</span><h3 id="event-delivery-title">
					{{ t('proofing_gallery', 'Private event deliveries') }}
				</h3>
			</div><NcButton variant="tertiary" :disabled="loading" @click="showSetup = !showSetup">
				{{ showSetup ? t('proofing_gallery', 'Hide setup') : t('proofing_gallery', 'Set up event') }}
			</NcButton>
		</header>
		<p>{{ t('proofing_gallery', 'Combine shared folders with exactly one private participant folder per client link. Originals are never copied.') }}</p>
		<div v-if="overview?.summary.total" class="event-summary">
			<div><strong>{{ overview.summary.total }}</strong><span>{{ t('proofing_gallery', 'Deliveries') }}</span></div><div><strong>{{ overview.summary.invited }}</strong><span>{{ t('proofing_gallery', 'Invited') }}</span></div><div><strong>{{ overview.summary.failed }}</strong><span>{{ t('proofing_gallery', 'Failed') }}</span></div>
		</div>
		<div v-if="showSetup && overview" class="event-setup">
			<div class="event-folders">
				<h4>{{ t('proofing_gallery', 'Folder access matrix') }}</h4><div v-for="folder in overview.folders" :key="folder.path" class="event-folder">
					<strong>{{ folder.name }}</strong><small>{{ t('proofing_gallery', '{count} media files', { count: folder.mediaCount }) }}</small><label><input type="checkbox" :checked="sharedRoots.includes(folder.path)" @change="toggleShared(folder.path, ($event.target as HTMLInputElement).checked)"> {{ t('proofing_gallery', 'Shared') }}</label><label><input type="checkbox" :checked="privateRoots.includes(folder.path)" @change="togglePrivate(folder.path, ($event.target as HTMLInputElement).checked)"> {{ t('proofing_gallery', 'Private recipient') }}</label>
				</div>
			</div>
			<div class="event-options">
				<label>{{ t('proofing_gallery', 'Recipient CSV') }}<input type="file" accept=".csv,text/csv" @change="importCsv"></label><label><input v-model="requirePin" type="checkbox" @change="togglePins"> {{ t('proofing_gallery', 'Generate an individual 8-character PIN') }}</label><label>{{ t('proofing_gallery', 'Expires on') }}<input v-model="expiresAt" type="date"></label>
			</div>
			<div class="event-table-wrap">
				<table>
					<thead>
						<tr>
							<th>{{ t('proofing_gallery', 'Folder') }}</th><th>{{ t('proofing_gallery', 'Recipient') }}</th><th>{{ t('proofing_gallery', 'Email') }}</th><th>{{ t('proofing_gallery', 'Language') }}</th><th v-if="requirePin">
								PIN
							</th>
						</tr>
					</thead><tbody>
						<tr v-for="row in rows" :key="row.folderPath">
							<td><code>{{ row.folderPath }}</code></td><td><input v-model="row.name" maxlength="120"></td><td><input v-model="row.email" type="email"></td><td>
								<select v-model="row.locale">
									<option :value="null">
										—
									</option><option value="de">
										DE
									</option><option value="en">
										EN
									</option>
								</select>
							</td><td v-if="requirePin">
								<input v-model="row.pin" minlength="8" maxlength="64">
							</td>
						</tr>
					</tbody>
				</table>
			</div>
			<NcButton variant="primary" :disabled="saving || !validRows.length || !gallery.shareToken" @click="createDeliveries">
				{{ saving ? t('proofing_gallery', 'Creating…') : t('proofing_gallery', 'Review and create {count} deliveries', { count: validRows.length }) }}
			</NcButton><small v-if="!gallery.shareToken">{{ t('proofing_gallery', 'Publish the gallery before creating recipient links.') }}</small>
		</div>
		<div v-if="overview?.items.length" class="recipient-list">
			<article v-for="recipient in overview.items" :key="recipient.id">
				<div><strong>{{ recipient.name }}</strong><span>{{ recipient.folderPath }} · {{ recipient.status }}</span></div><a v-if="recipient.link"
					:href="recipient.link.url"
					target="_blank"
					rel="noopener">{{ t('proofing_gallery', 'Open') }}</a><NcButton v-if="recipient.email"
						variant="tertiary"
						:disabled="inviting === recipient.id"
						@click="invite(recipient.id)">
						{{ recipient.status === 'invited' ? t('proofing_gallery', 'Send again') : t('proofing_gallery', 'Invite') }}
					</NcButton>
			</article>
		</div>
	</section>
</template>

<style scoped>
.event-manager { display: grid; gap: 16px; padding: 28px 0; border-top: 1px solid var(--color-border); }

.event-manager > header { display: flex; align-items: end; justify-content: space-between; gap: 16px; }

.event-manager header span { color: var(--color-primary-element); font-size: 11px; font-weight: 800; letter-spacing: .12em; }

.event-manager h3,.event-manager h4,.event-manager p { margin: 0; }

.event-summary { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 8px; }

.event-summary div { display: grid; padding: 14px; border: 1px solid var(--color-border); }

.event-summary strong { font-size: 24px; }

.event-setup { display: grid; gap: 18px; padding: 18px; border: 1px solid var(--color-border); background: var(--color-background-hover); }

.event-folders { display: grid; grid-template-columns: repeat(auto-fit,minmax(220px,1fr)); gap: 8px; }

.event-folders h4 { grid-column: 1/-1; }

.event-folder { display: grid; grid-template-columns: 1fr auto; gap: 6px 12px; padding: 12px; background: var(--color-main-background); }

.event-folder small { text-align: end; }

.event-folder label { font-size: 12px; }

.event-options { display: flex; flex-wrap: wrap; gap: 16px; }

.event-options label { display: grid; gap: 5px; }

.event-table-wrap { max-width: 100%; overflow: auto; }

.event-table-wrap table { width: 100%; border-collapse: collapse; }

.event-table-wrap :is(th,td) { padding: 7px; text-align: start; white-space: nowrap; }

.event-table-wrap input { min-width: 150px; }

.recipient-list { display: grid; gap: 7px; }

.recipient-list article { display: flex; align-items: center; gap: 10px; padding: 12px; border: 1px solid var(--color-border); }

.recipient-list article div { display: grid; min-width: 0; margin-inline-end: auto; }

.recipient-list article span { overflow: hidden; color: var(--color-text-maxcontrast); text-overflow: ellipsis; white-space: nowrap; }@media(max-width:640px){.event-manager > header { align-items: stretch; flex-direction: column; }.event-summary { grid-template-columns: 1fr; }.event-options { display: grid; }.recipient-list article { align-items: stretch; flex-direction: column; }.recipient-list article div { width: 100%; }}
</style>
