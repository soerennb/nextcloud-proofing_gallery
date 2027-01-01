<script setup lang="ts">
import { generateUrl } from '@nextcloud/router'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '../l10n.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

import {
	deleteNotificationSubscription,
	fetchManagers,
	fetchNotificationSubscriptions,
	saveNotificationSubscription,
} from '../services/galleryApi.ts'
import type { Gallery, NotificationEventType, NotificationSubscription } from '../types.ts'

const personalSettingsUrl = generateUrl('/settings/user/additional') + '#proofing-gallery-personal'
const props = defineProps<{ gallery: Gallery }>()
const subscriptions = ref<NotificationSubscription[]>([])
const recipients = ref<Array<{ uid: string; label: string }>>([])
const loading = ref(true)
const loadFailed = ref(false)
const saving = ref(false)
const saveFailed = ref(false)
const savedOnce = ref(false)
const recipientUid = ref(props.gallery.ownerUid)
const frequency = ref<'immediate' | 'daily'>('daily')
const locale = ref<'auto' | 'en' | 'de'>('auto')
const emailEnabled = ref(false)
const nativeEnabled = ref(true)
const eventTypes = ref<NotificationEventType[]>(['comment.created', 'selection.created', 'upload.received'])
const nativeEventTypes = ref<NotificationEventType[]>(['comment.created', 'selection.created', 'upload.received'])
const eventOptions: Array<{ value: NotificationEventType; label: string }> = [
	{ value: 'comment.created', label: t('proofing_gallery', 'New comments') },
	{ value: 'comment.updated', label: t('proofing_gallery', 'Edited comments') },
	{ value: 'selection.created', label: t('proofing_gallery', 'New selections') },
	{ value: 'like.changed', label: t('proofing_gallery', 'Likes') },
	{ value: 'color.changed', label: t('proofing_gallery', 'Color states') },
	{ value: 'upload.received', label: t('proofing_gallery', 'New uploads') },
	{ value: 'upload.accepted', label: t('proofing_gallery', 'Accepted uploads') },
	{ value: 'upload.rejected', label: t('proofing_gallery', 'Rejected uploads') },
]
const selectedExisting = computed(() => subscriptions.value.find(item => item.recipientUid === recipientUid.value))
const incomplete = computed(() => (!emailEnabled.value && !nativeEnabled.value)
	|| (emailEnabled.value && eventTypes.value.length === 0)
	|| (nativeEnabled.value && nativeEventTypes.value.length === 0))
const draft = computed(() => ({
	recipientUid: recipientUid.value,
	eventTypes: [...eventTypes.value],
	frequency: frequency.value,
	locale: locale.value,
	emailEnabled: emailEnabled.value,
	nativeEnabled: nativeEnabled.value,
	nativeEventTypes: [...nativeEventTypes.value],
}))
// An existing subscription saves itself like every other gallery setting; only a new recipient needs "Subscribe".
let lastSaved = ''
let pending: { value: typeof draft.value } | null = null
let timer: number | undefined
let queue: Promise<void> = Promise.resolve()

watch(draft, value => {
	if (!selectedExisting.value || JSON.stringify(value) === lastSaved) return
	window.clearTimeout(timer)
	pending = incomplete.value ? null : { value }
	if (pending) timer = window.setTimeout(flush, 500)
}, { flush: 'sync' })

function flush() {
	window.clearTimeout(timer)
	const next = pending?.value
	pending = null
	if (next) queue = queue.then(() => persist(next, true))
}
onBeforeUnmount(flush)

async function load() {
	flush()
	await queue
	loading.value = true
	loadFailed.value = false
	try {
		const [items, managers] = await Promise.all([
			fetchNotificationSubscriptions(props.gallery.id),
			fetchManagers(props.gallery.id),
		])
		subscriptions.value = items
		recipients.value = [
			{ uid: props.gallery.ownerUid, label: t('proofing_gallery', '{name} (owner)', { name: props.gallery.ownerUid }) },
			...managers.filter(manager => manager.type === 'user').map(manager => ({ uid: manager.principalId, label: manager.principalId })),
		]
		selectRecipient()
	} catch {
		loadFailed.value = true
	} finally {
		loading.value = false
	}
}

function chooseRecipient(event: Event) {
	// Send open changes before the form switches to another person.
	flush()
	recipientUid.value = (event.target as HTMLSelectElement).value
	selectRecipient()
}

function selectRecipient() {
	saveFailed.value = savedOnce.value = false
	lastSaved = ''
	applyRecipient()
	lastSaved = JSON.stringify(draft.value)
	window.clearTimeout(timer)
	pending = null
}

function applyRecipient() {
	const existing = subscriptions.value.find(item => item.recipientUid === recipientUid.value)
	if (!existing) {
		frequency.value = 'daily'
		locale.value = 'auto'
		emailEnabled.value = false
		nativeEnabled.value = true
		eventTypes.value = ['comment.created', 'selection.created', 'upload.received']
		nativeEventTypes.value = ['comment.created', 'selection.created', 'upload.received']
		return
	}
	frequency.value = existing.channels.email.frequency
	locale.value = existing.channels.email.locale
	emailEnabled.value = existing.channels.email.enabled
	nativeEnabled.value = existing.channels.nextcloud.enabled
	eventTypes.value = [...existing.channels.email.eventTypes]
	nativeEventTypes.value = [...existing.channels.nextcloud.eventTypes]
}

async function save() {
	if (!incomplete.value) await persist(draft.value, false)
}

async function persist(value: typeof draft.value, quiet: boolean) {
	saving.value = true
	saveFailed.value = false
	try {
		const subscription = await saveNotificationSubscription(props.gallery.id, value)
		if (value.recipientUid === recipientUid.value) lastSaved = JSON.stringify(value)
		const index = subscriptions.value.findIndex(item => item.id === subscription.id)
		if (index === -1) subscriptions.value.push(subscription)
		else subscriptions.value[index] = subscription
		if (quiet) savedOnce.value = true
		else showSuccess(t('proofing_gallery', 'Notification subscription saved.'))
	} catch {
		if (value.recipientUid === recipientUid.value) saveFailed.value = true
		showError(t('proofing_gallery', 'The notification subscription could not be saved.'))
	} finally {
		saving.value = false
	}
}

async function remove() {
	if (!selectedExisting.value) return
	window.clearTimeout(timer)
	pending = null
	await queue
	try {
		await deleteNotificationSubscription(props.gallery.id, selectedExisting.value.id)
		subscriptions.value = subscriptions.value.filter(item => item.id !== selectedExisting.value?.id)
		selectRecipient()
		showSuccess(t('proofing_gallery', 'Notification subscription removed.'))
	} catch {
		showError(t('proofing_gallery', 'The notification subscription could not be removed.'))
	}
}

onMounted(load)
defineExpose({ load })
</script>

<template>
	<section class="notification-panel" aria-labelledby="notification-title">
		<header>
			<h2 id="notification-title">
				{{ t('proofing_gallery', 'Notifications') }}
			</h2>
			<p>{{ t('proofing_gallery', 'Choose how owners and individual gallery managers receive important updates.') }}</p>
			<p class="notification-panel__related">
				{{ t('proofing_gallery', 'Channels and the default for every gallery are in') }}
				<a :href="personalSettingsUrl">{{ t('proofing_gallery', 'Studio settings') }}</a>.
			</p>
		</header>
		<div v-if="loading" class="notification-loading">
			<NcLoadingIcon :size="24" />
		</div>
		<div v-else-if="loadFailed" role="alert">
			{{ t('proofing_gallery', 'Notification subscriptions could not be loaded.') }}
			<NcButton @click="load">
				{{ t('proofing_gallery', 'Try again') }}
			</NcButton>
		</div>
		<template v-else>
			<div class="notification-fields notification-fields--recipient">
				<label>
					<span>{{ t('proofing_gallery', 'Recipient') }}</span>
					<select :value="recipientUid" name="notificationRecipient" @change="chooseRecipient">
						<option v-for="recipient in recipients" :key="recipient.uid" :value="recipient.uid">{{ recipient.label }}</option>
					</select>
				</label>
			</div>
			<section class="notification-channel">
				<NcCheckboxRadioSwitch v-model="nativeEnabled" type="switch">
					{{ t('proofing_gallery', 'Nextcloud notification center') }}
				</NcCheckboxRadioSwitch>
				<p>{{ t('proofing_gallery', 'Important updates appear in the Nextcloud bell and supported clients. Repeated events are grouped.') }}</p>
				<fieldset v-if="nativeEnabled" class="notification-events">
					<legend>{{ t('proofing_gallery', 'Important events') }}</legend>
					<NcCheckboxRadioSwitch
						v-for="option in eventOptions.filter(item => ['comment.created', 'selection.created', 'upload.received'].includes(item.value))"
						:key="`native-${option.value}`"
						v-model="nativeEventTypes"
						type="checkbox"
						:value="option.value">
						{{ option.label }}
					</NcCheckboxRadioSwitch>
				</fieldset>
			</section>
			<section class="notification-channel">
				<NcCheckboxRadioSwitch v-model="emailEnabled" type="switch">
					{{ t('proofing_gallery', 'Email digest') }}
				</NcCheckboxRadioSwitch>
				<div v-if="emailEnabled" class="notification-fields">
					<label>
						<span>{{ t('proofing_gallery', 'Delivery') }}</span>
						<select v-model="frequency" name="notificationFrequency">
							<option value="daily">{{ t('proofing_gallery', 'Daily digest') }}</option>
							<option value="immediate">{{ t('proofing_gallery', 'As soon as possible') }}</option>
						</select>
					</label>
					<label>
						<span>{{ t('proofing_gallery', 'Email language') }}</span>
						<select v-model="locale" name="notificationLocale">
							<option value="auto">{{ t('proofing_gallery', 'Gallery language') }}</option>
							<option value="en">{{ t('proofing_gallery', 'English') }}</option>
							<option value="de">{{ t('proofing_gallery', 'German') }}</option>
						</select>
					</label>
				</div>
				<fieldset v-if="emailEnabled" class="notification-events">
					<legend>{{ t('proofing_gallery', 'Events') }}</legend>
					<NcCheckboxRadioSwitch
						v-for="option in eventOptions"
						:key="option.value"
						v-model="eventTypes"
						type="checkbox"
						:value="option.value">
						{{ option.label }}
					</NcCheckboxRadioSwitch>
				</fieldset>
			</section>
			<p v-if="incomplete" class="notification-warning" role="status">
				{{ selectedExisting ? t('proofing_gallery', 'Choose at least one event. Until then the last saved setting applies.') : t('proofing_gallery', 'Choose at least one event.') }}
			</p>
			<div class="notification-actions">
				<NcButton v-if="!selectedExisting"
					variant="primary"
					:disabled="saving || incomplete"
					@click="save">
					{{ saving ? t('proofing_gallery', 'Saving…') : t('proofing_gallery', 'Subscribe') }}
				</NcButton>
				<NcButton v-else-if="saveFailed" :disabled="saving || incomplete" @click="save">
					{{ t('proofing_gallery', 'Save again') }}
				</NcButton>
				<span v-else class="notification-actions__state" role="status">{{ saving ? t('proofing_gallery', 'Saving…') : savedOnce && !incomplete ? t('proofing_gallery', 'Saved') : t('proofing_gallery', 'Changes are saved automatically.') }}</span>
				<NcButton v-if="selectedExisting"
					class="studio-button--danger"
					variant="tertiary"
					@click="remove">
					{{ t('proofing_gallery', 'Remove subscription') }}
				</NcButton>
			</div>
		</template>
	</section>
</template>

<style scoped>
.notification-panel__related { color: var(--studio-muted); font-size: 13px; }

.notification-panel__related a { color: var(--studio-accent); font-weight: 600; }

.notification-panel {
	display: grid;
	gap: 16px;
	padding-top: 8px;
	border-top: 1px solid var(--color-border);
}

.notification-panel h2,
.notification-panel p {
	margin: 0;
}

.notification-panel h2 {
	font-size: 20px;
}

.notification-panel header p,
.notification-warning {
	color: var(--color-text-maxcontrast);
	font-size: 13px;
}

.notification-fields {
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: 8px;
}

.notification-fields--recipient { grid-template-columns: minmax(0, 1fr); }

.notification-channel {
	display: grid;
	gap: 10px;
	padding: 14px;
	border: 1px solid var(--color-border);
	border-radius: 10px;
	background: var(--color-background-hover);
}

.notification-channel > p { color: var(--color-text-maxcontrast); font-size: 13px; }

.notification-fields label {
	display: grid;
	gap: 5px;
	font-size: 13px;
}

.notification-fields select {
	min-height: 44px;
	padding: 0 10px;
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: 6px;
	background: var(--color-main-background);
	color: var(--color-main-text);
}

.notification-events {
	display: grid;
	grid-template-columns: repeat(2, minmax(0, 1fr));
	gap: 4px 16px;
	margin: 0;
	padding: 0;
	border: 0;
}

.notification-events legend {
	grid-column: 1 / -1;
	margin-bottom: 4px;
	font-weight: 600;
}

.notification-actions__state { color: var(--studio-muted); font-size: 13px; }

.notification-actions {
	display: flex;
	align-items: center;
	flex-wrap: wrap;
	gap: 8px;
}

.notification-loading {
	display: grid;
	min-height: 70px;
	place-items: center;
}

@media (max-width: 700px) {
	.notification-fields,
	.notification-events {
		grid-template-columns: 1fr;
	}
}
</style>
