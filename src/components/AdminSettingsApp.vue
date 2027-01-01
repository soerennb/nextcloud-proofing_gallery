<script setup lang="ts">
import StudioTextField from './StudioTextField.vue'
import { confirmAction } from '../services/confirmAction.ts'
import { useStudioTheme } from '../composables/useStudioTheme.ts'
import { mediaSortOptions, sortDirectionLabel } from '../domain/mediaSorting.ts'
import axios from '@nextcloud/axios'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '../l10n.ts'
import { generateOcsUrl } from '@nextcloud/router'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcCheckboxRadioSwitch from '@nextcloud/vue/components/NcCheckboxRadioSwitch'
import NcNoteCard from '@nextcloud/vue/components/NcNoteCard'
import NcSettingsSection from '@nextcloud/vue/components/NcSettingsSection'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, toRaw, watch } from 'vue'

import { adminSettingsCategoryPath, normalizeAdminSettingsCategory } from '../domain/adminSettingsNavigation.ts'
import type { AdminSettingsCategory as Category } from '../domain/adminSettingsNavigation.ts'
import { galleryPurposeLabels } from '../domain/gallerySettingsOptions.ts'
import { creatablePurposes } from '../domain/projectCreation.ts'
import type { AdminDomain, AdminDomainPage, AdminSettingsState } from '../types/adminSettings.ts'
import AdminDocumentation from './AdminDocumentation.vue'
import AdminGalleryRollout from './AdminGalleryRollout.vue'
import AdminGroupSelect from './AdminGroupSelect.vue'
import SettingsSaveBar from './SettingsSaveBar.vue'
import AdminHealthChecks from './AdminHealthChecks.vue'

useStudioTheme('proofing-gallery-admin')

const props = defineProps<{ initialState: AdminSettingsState }>()
function clone<T>(value: T): T { return structuredClone(toRaw(value)) }
const category = ref<Category>(normalizeAdminSettingsCategory(window.location.hash))
const saved = ref(clone(props.initialState))
const draft = ref(clone(props.initialState))
const saving = ref(false)
const refreshing = ref(false)
const statusFailed = ref(false)
const refreshedAt = ref<number | null>(null)
const domains = ref<AdminDomain[]>([])
const domainTotal = ref(0)
const domainCursor = ref<string | null>(null)
const domainStatus = ref<'active' | 'pending' | 'verified' | 'revoked' | 'all'>('active')
const domainSearchInput = ref('')
const domainSearch = ref('')
const domainsLoading = ref(false)
const domainsLoadingMore = ref(false)
const domainsLoaded = ref(false)
const domainError = ref('')
const domainActionId = ref<number | null>(null)
const logoInput = ref<HTMLInputElement | null>(null)
const logoBusy = ref(false)
const logoVersion = ref(Date.now())
const dirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(saved.value))
const settings = computed(() => draft.value.instanceSettings)
const policies = computed(() => draft.value.policies)
const defaults = computed(() => draft.value.galleryDefaults)
const features = computed(() => settings.value.features)
const semanticHttps = computed(() => settings.value.semantic.provider === 'https')
const logoUrl = computed(() => settings.value.branding.logoAssetId
	? `${generateOcsUrl('/apps/proofing_gallery/api/v1/admin/branding/logo')}?v=${logoVersion.value}`
	: null)
let domainRequest = 0
let domainSearchTimer: ReturnType<typeof setTimeout> | null = null

const categories: Array<{ id: Category; label: string; description: string }> = [
	{ id: 'general', label: t('proofing_gallery', 'Access and features'), description: t('proofing_gallery', 'Who may use which tools') },
	{ id: 'defaults', label: t('proofing_gallery', 'Defaults and branding'), description: t('proofing_gallery', 'New galleries and studio look') },
	{ id: 'media', label: t('proofing_gallery', 'Media'), description: t('proofing_gallery', 'Processing, video and search') },
	{ id: 'security', label: t('proofing_gallery', 'Limits and sharing'), description: t('proofing_gallery', 'Uploads, retention and public links') },
	{ id: 'operations', label: t('proofing_gallery', 'Status and domains'), description: t('proofing_gallery', 'Health checks and custom domains') },
	{ id: 'documentation', label: t('proofing_gallery', 'Documentation'), description: t('proofing_gallery', 'Administrator guide') },
]

const mainFeatures = [
	['galleryCreation', t('proofing_gallery', 'Create galleries'), t('proofing_gallery', 'Allow permitted users to create new galleries.')],
	['publicPublishing', t('proofing_gallery', 'Publish public galleries'), t('proofing_gallery', 'Existing public links remain available when this is turned off.')],
	['guestUploads', t('proofing_gallery', 'Guest uploads'), t('proofing_gallery', 'Turn off and save to block new guest uploads.')],
	['downloads', t('proofing_gallery', 'Downloads'), t('proofing_gallery', 'Turn off and save to block all public downloads, including selections.')],
	['emailInvitations', t('proofing_gallery', 'Email invitations'), t('proofing_gallery', 'Allow photographers to send gallery links by email.')],
	['nextcloudNotifications', t('proofing_gallery', 'Nextcloud notifications'), t('proofing_gallery', 'Show important gallery updates in the Nextcloud notification center. Users pick their channels in their personal Proofing Gallery settings.')],
] as const
const workflowFeatures = [
	['likes', t('proofing_gallery', 'Likes'), t('proofing_gallery', 'Clients mark the photos they like with a heart.')],
	['comments', t('proofing_gallery', 'Comments'), t('proofing_gallery', 'Clients write notes on individual photos.')],
	['annotations', t('proofing_gallery', 'Image annotations'), t('proofing_gallery', 'Clients mark a spot in a photo and comment on it. Needs comments.')],
	['selections', t('proofing_gallery', 'Client selections'), t('proofing_gallery', 'Clients put together and submit a selection of photos.')],
	['guestRatings', t('proofing_gallery', 'Client star ratings and pick or reject'), t('proofing_gallery', 'Clients rate photos with stars and keep or reject them.')],
	['ownerCulling', t('proofing_gallery', 'Photographer culling'), t('proofing_gallery', 'Photographers rate and sort their own photos before sharing.')],
	['lifecycleAutomation', t('proofing_gallery', 'Lifecycle automation'), t('proofing_gallery', 'Galleries are archived and cleaned up automatically after the periods you set.')],
	['recursiveGalleries', t('proofing_gallery', 'Galleries with subfolders'), t('proofing_gallery', 'Galleries can show the photos of all subfolders together.')],
	['multiplePublicLinks', t('proofing_gallery', 'Multiple public links'), t('proofing_gallery', 'A gallery can have several client links, each with its own permissions.')],
] as const

const limitGroups = [
	{ label: t('proofing_gallery', 'Delivery'), fields: [
		['maxSelectionFiles', t('proofing_gallery', 'Maximum files per delivery'), 1, 1, 1000],
		['maxSelectionBytes', t('proofing_gallery', 'Maximum delivery size (MiB)'), 1048576, 1, 20480],
		['maxGalleryDownloadFiles', t('proofing_gallery', 'Maximum files per gallery download'), 1, 1, 1000],
	] },
	{ label: t('proofing_gallery', 'Uploads and sessions'), fields: [
		['maxUploadBytes', t('proofing_gallery', 'Maximum guest upload (MiB)'), 1048576, 1, 20480],
		['maxGuestSessionsPerGallery', t('proofing_gallery', 'Maximum active guest sessions per gallery'), 1, 1, 100000],
	] },
	{ label: t('proofing_gallery', 'Retention'), fields: [
		['eventRetentionDays', t('proofing_gallery', 'Activity history (days)'), 1, 7, 3650],
		['previewRetentionDays', t('proofing_gallery', 'Watermarked previews (days)'), 1, 1, 365],
		['shareAuditRetentionDays', t('proofing_gallery', 'Share audit retention (days)'), 1, 7, 3650],
	] },
] as const
const limitFields = limitGroups.flatMap(group => [...group.fields])

interface PendingField { category: Category; key: string; label: string; change?: string }

function describeChange(value: unknown, key: string) {
	if (typeof value === 'boolean') return value ? t('proofing_gallery', 'On') : t('proofing_gallery', 'Off')
	if (Array.isArray(value)) return value.join(', ') || t('proofing_gallery', 'All groups')
	if (typeof value !== 'number') return ''
	const scale = limitFields.find(field => field[0] === key)?.[2] ?? 1
	return Number.isFinite(value) ? String(value / scale) : t('proofing_gallery', 'Empty')
}

const pendingFields = computed(() => {
	const fields: PendingField[] = []
	function compare(section: Category, key: string, label: string, read: (state: AdminSettingsState) => unknown) {
		const before = read(saved.value)
		const after = read(draft.value)
		if (JSON.stringify(before) === JSON.stringify(after)) return
		const from = describeChange(before, key)
		const to = describeChange(after, key)
		fields.push({ category: section, key, label, change: from && to ? t('proofing_gallery', '{from} → {to}', { from, to }) : '' })
	}
	for (const [key, label] of [...mainFeatures, ...workflowFeatures]) compare('general', key, label, state => state.instanceSettings.features[key])
	for (const [key, label] of limitFields) compare('security', key, label, state => state.policies[key])
	compare('general', 'access.creatorGroups', t('proofing_gallery', 'Who can create galleries'), state => state.instanceSettings.access.creatorGroups)
	compare('general', 'access.publisherGroups', t('proofing_gallery', 'Who can share galleries with clients'), state => state.instanceSettings.access.publisherGroups)
	compare('defaults', 'workflow.defaultPurpose', t('proofing_gallery', 'Purpose'), state => state.instanceSettings.workflow.defaultPurpose)
	compare('defaults', 'publicLocale', t('proofing_gallery', 'Client language'), state => state.galleryDefaults.publicLocale)
	compare('defaults', 'presentation.theme', t('proofing_gallery', 'Theme'), state => state.galleryDefaults.presentation.theme)
	compare('defaults', 'presentation.layout', t('proofing_gallery', 'Layout'), state => state.galleryDefaults.presentation.layout)
	compare('defaults', 'navigation.sortBy', t('proofing_gallery', 'Default sort'), state => state.galleryDefaults.navigation.sortBy)
	compare('defaults', 'navigation.sortDirection', t('proofing_gallery', 'Sort direction'), state => state.galleryDefaults.navigation.sortDirection)
	compare('defaults', 'presentation.tileSize', t('proofing_gallery', 'Thumbnail size'), state => state.galleryDefaults.presentation.tileSize)
	compare('defaults', 'presentation.tileGap', t('proofing_gallery', 'Spacing'), state => state.galleryDefaults.presentation.tileGap)
	compare('defaults', 'presentation.tileRadius', t('proofing_gallery', 'Image corners'), state => state.galleryDefaults.presentation.tileRadius)
	compare('defaults', 'branding.accentColor', t('proofing_gallery', 'Accent color'), state => state.instanceSettings.branding.accentColor)
	compare('defaults', 'branding.studioName', t('proofing_gallery', 'Studio name'), state => state.instanceSettings.branding.studioName)
	compare('defaults', 'branding.contact', t('proofing_gallery', 'Studio contact'), state => state.instanceSettings.branding.contact)
	compare('media', 'media.videoTranscoding', t('proofing_gallery', 'FFmpeg transcoding'), state => state.instanceSettings.media.videoTranscoding)
	compare('media', 'media.ffmpegPath', t('proofing_gallery', 'FFmpeg executable'), state => state.instanceSettings.media.ffmpegPath)
	compare('media', 'media.transcodeConcurrency', t('proofing_gallery', 'Parallel transcodes'), state => state.instanceSettings.media.transcodeConcurrency)
	compare('media', 'media.transcodePreset', t('proofing_gallery', 'Encoding preset'), state => state.instanceSettings.media.transcodePreset)
	compare('media', 'semantic.provider', t('proofing_gallery', 'Provider'), state => state.instanceSettings.semantic.provider)
	compare('media', 'semantic.endpoint', t('proofing_gallery', 'Provider endpoint'), state => state.instanceSettings.semantic.endpoint)
	compare('media', 'semantic.model', t('proofing_gallery', 'Model'), state => state.instanceSettings.semantic.model)
	compare('media', 'semantic.externalTransfer', t('proofing_gallery', 'Allow external preview transfer'), state => state.instanceSettings.semantic.externalTransfer)
	compare('security', 'customDomains.enabled', t('proofing_gallery', 'Allow custom domain requests'), state => state.instanceSettings.customDomains.enabled)
	compare('security', 'livePush.enabled', t('proofing_gallery', 'Allow uploads directly from cameras'), state => state.instanceSettings.livePush.enabled)
	compare('security', 'retention.enabled', t('proofing_gallery', 'Allow gallery owners to opt in'), state => state.instanceSettings.retention.enabled)
	compare('security', 'retention.systemTagId', t('proofing_gallery', 'Retention system tag'), state => state.instanceSettings.retention.systemTagId)
	return fields
})

async function reviewChange(field: PendingField) {
	document.querySelector('.admin-changes')?.removeAttribute('open')
	setCategory(field.category)
	await nextTick()
	// Conditional fields can be hidden by their own parent switch.
	const parent = field.key.startsWith('media.')
		? 'media.videoTranscoding'
		: field.key.startsWith('semantic.') ? 'semantic.provider' : 'retention.enabled'
	const find = (key: string) => document.querySelector<HTMLElement>(`.admin-settings [data-setting="${key}"]`)
	const element = find(field.key) ?? find(parent)
	if (!element) return
	const target = element.matches('input, select, button') ? element : element.querySelector<HTMLElement>('input, select, button, [tabindex]')
	element.scrollIntoView({ block: 'center' })
	target?.focus({ preventScroll: true })
}

function warnBeforeLeaving(event: BeforeUnloadEvent) {
	event.preventDefault()
	event.returnValue = ''
}

watch(dirty, (changed, _, onCleanup) => {
	if (!changed) return
	window.addEventListener('beforeunload', warnBeforeLeaving)
	onCleanup(() => window.removeEventListener('beforeunload', warnBeforeLeaving))
})

function scaledPolicy(key: string, scale: number) { return policies.value[key] / scale }
function invalidNumber(value: number, min: number, max: number) {
	return !Number.isInteger(value) || value < min || value > max
}
function rangeMessage(min: number, max: number) {
	return t('proofing_gallery', 'Enter a whole number from {min} to {max}.', { min, max })
}
let lastConcurrency = settings.value.media.transcodeConcurrency
const concurrencyRestored = ref(false)
watch(() => settings.value.media.transcodeConcurrency, value => {
	if (!invalidNumber(value, 1, 4)) lastConcurrency = value
}, { flush: 'sync' })
watch(() => settings.value.media.videoTranscoding, enabled => {
	concurrencyRestored.value = !enabled && invalidNumber(settings.value.media.transcodeConcurrency, 1, 4)
	if (concurrencyRestored.value) settings.value.media.transcodeConcurrency = lastConcurrency
})
const invalidLimits = computed(() => {
	const errors: Record<string, string> = {}
	for (const [key, , scale, min, max] of limitFields) {
		if (invalidNumber(scaledPolicy(key, scale), min, max)) errors[key] = rangeMessage(min, max)
	}
	if (invalidNumber(settings.value.media.transcodeConcurrency, 1, 4)) errors['media.transcodeConcurrency'] = rangeMessage(1, 4)
	return errors
})
function setScaledPolicy(key: string, scale: number, value: string) { policies.value[key] = value === '' ? Number.NaN : Number(value) * scale }
const invalidCount = computed(() => pendingFields.value.filter(field => invalidLimits.value[field.key]).length)
let lastSetting: string | undefined
function trackSetting(event: Event) {
	const key = (event.target as Element).closest<HTMLElement>('[data-setting]')?.dataset.setting
	if (key) lastSetting = key
}
async function discard() {
	const target = pendingFields.value.find(field => field.key === lastSetting) ?? pendingFields.value.at(-1)
	const count = pendingFields.value.length
	const areas = categories.filter(section => pendingFields.value.some(field => field.category === section.id))
	if (count > 1 && !await confirmAction({
		name: t('proofing_gallery', 'Discard {count} changes?', { count }),
		message: t('proofing_gallery', 'Changes in these sections will be lost: {areas}', { areas: areas.map(area => area.label).join(', ') }),
		confirmLabel: t('proofing_gallery', 'Discard'),
		destructive: true,
	})) return
	draft.value = clone(saved.value)
	concurrencyRestored.value = false
	if (target) await reviewChange(target)
}

async function uploadLogo(event: Event) {
	const file = (event.target as HTMLInputElement).files?.[0]
	if (!file || logoBusy.value) return
	logoBusy.value = true
	try {
		const body = new FormData()
		body.append('logo', file)
		const { data } = await axios.post<{ branding: AdminSettingsState['instanceSettings']['branding'] }>(generateOcsUrl('/apps/proofing_gallery/api/v1/admin/branding/logo'), body)
		settings.value.branding.logoAssetId = data.branding.logoAssetId
		saved.value.instanceSettings.branding.logoAssetId = data.branding.logoAssetId
		logoVersion.value = Date.now()
		showSuccess(t('proofing_gallery', 'Studio logo updated.'))
	} catch { showError(t('proofing_gallery', 'The studio logo could not be uploaded.')) } finally {
		logoBusy.value = false
		if (logoInput.value) logoInput.value.value = ''
	}
}

async function removeLogo() {
	if (!settings.value.branding.logoAssetId || logoBusy.value) return
	logoBusy.value = true
	try {
		const { data } = await axios.delete<{ branding: AdminSettingsState['instanceSettings']['branding'] }>(generateOcsUrl('/apps/proofing_gallery/api/v1/admin/branding/logo'))
		settings.value.branding.logoAssetId = data.branding.logoAssetId
		saved.value.instanceSettings.branding.logoAssetId = data.branding.logoAssetId
		showSuccess(t('proofing_gallery', 'Studio logo removed.'))
	} catch { showError(t('proofing_gallery', 'The studio logo could not be removed.')) } finally { logoBusy.value = false }
}

function setCategory(next: Category, historyMode: 'push' | 'replace' = 'push') {
	const changed = category.value !== next
	category.value = next
	if (changed) document.querySelector('.admin-settings')?.scrollIntoView({ block: 'start' })
	const path = adminSettingsCategoryPath(next)
	if (window.location.hash !== path) history[historyMode === 'push' ? 'pushState' : 'replaceState'](null, '', path)
	if (next === 'operations') {
		refreshStatus()
		if (!domainsLoaded.value) refreshDomains(false)
	}
}

function syncCategoryFromHistory() {
	setCategory(normalizeAdminSettingsCategory(window.location.hash), 'replace')
}

async function refreshStatus() {
	if (refreshing.value) return
	refreshing.value = true
	try {
		const { data } = await axios.get<AdminSettingsState>(generateOcsUrl('/apps/proofing_gallery/api/v1/admin/settings'))
		draft.value.health = data.health
		draft.value.coreSharing = data.coreSharing
		draft.value.retentionConfiguration = data.retentionConfiguration
		saved.value.health = clone(data.health)
		saved.value.coreSharing = clone(data.coreSharing)
		saved.value.retentionConfiguration = clone(data.retentionConfiguration)
		statusFailed.value = false
		refreshedAt.value = Date.now()
	} catch {
		statusFailed.value = true
	} finally { refreshing.value = false }
}

async function refreshDomains(append: boolean) {
	if (append && (!domainCursor.value || domainsLoadingMore.value)) return
	const request = ++domainRequest
	if (append) domainsLoadingMore.value = true
	else domainsLoading.value = true
	domainError.value = ''
	try {
		const { data } = await axios.get<AdminDomainPage>(generateOcsUrl('/apps/proofing_gallery/api/v1/admin/domains'), {
			params: {
				limit: 50,
				cursor: append ? domainCursor.value : undefined,
				status: domainStatus.value,
				search: domainSearch.value || undefined,
			},
		})
		if (request !== domainRequest) return
		domains.value = append ? [...domains.value, ...data.items] : data.items
		domainTotal.value = data.total
		domainCursor.value = data.nextCursor
		domainsLoaded.value = true
	} catch {
		if (request === domainRequest) domainError.value = t('proofing_gallery', 'Custom domains could not be loaded.')
	} finally {
		if (request === domainRequest) {
			domainsLoading.value = false
			domainsLoadingMore.value = false
		}
	}
}

async function save() {
	if (!dirty.value || saving.value) return
	const invalid = pendingFields.value.find(field => invalidLimits.value[field.key])
	if (invalid) return reviewChange(invalid)
	saving.value = true
	try {
		const payload = {
			instanceSettings: draft.value.instanceSettings,
			policies: draft.value.policies,
			galleryDefaults: draft.value.galleryDefaults,
		}
		const { data } = await axios.put<AdminSettingsState>(generateOcsUrl('/apps/proofing_gallery/api/v1/admin/settings'), payload)
		draft.value = { ...draft.value, ...data }
		saved.value = clone(draft.value)
		concurrencyRestored.value = false
		showSuccess(t('proofing_gallery', 'Settings saved.'))
	} catch (error) {
		const message = (error as { response?: { data?: { message?: string, ocs?: { data?: { message?: string } } } } }).response?.data
		showError(message?.ocs?.data?.message || message?.message || t('proofing_gallery', 'Settings could not be saved. Your changes are still here; try again in a moment.'))
	} finally { saving.value = false }
}

async function deleteSemanticIndex() {
	if (!await confirmAction({
		name: t('proofing_gallery', 'Delete the whole semantic search index?'),
		message: t('proofing_gallery', 'Search by image content stops working until every gallery has been indexed again. This cannot be undone.'),
		confirmLabel: t('proofing_gallery', 'Delete index'),
		destructive: true,
	})) return
	try {
		const { data } = await axios.delete<{ deleted: number }>(generateOcsUrl('/apps/proofing_gallery/api/v1/admin/semantic-index'))
		showSuccess(t('proofing_gallery', 'Deleted {count} semantic index entries.', { count: data.deleted }))
	} catch { showError(t('proofing_gallery', 'The semantic index could not be deleted.')) }
}

async function domainAction(id: number, action: 'verify' | 'revoke') {
	if (action === 'revoke' && !await confirmAction({
		name: t('proofing_gallery', 'Revoke this custom domain?'),
		message: t('proofing_gallery', 'The gallery is no longer reachable at this domain. Its standard link keeps working.'),
		confirmLabel: t('proofing_gallery', 'Revoke domain'),
		destructive: true,
	})) return
	domainActionId.value = id
	try {
		const endpoint = generateOcsUrl(`/apps/proofing_gallery/api/v1/admin/domains/${id}`)
		if (action === 'verify') {
			const { data } = await axios.post<AdminDomain>(`${endpoint}/verify`)
			if (domainStatus.value === 'pending') {
				domains.value = domains.value.filter(domain => domain.id !== id)
				domainTotal.value = Math.max(0, domainTotal.value - 1)
			} else {
				domains.value = domains.value.map(domain => domain.id === id ? data : domain)
			}
			showSuccess(t('proofing_gallery', 'Domain verified.'))
		} else {
			await axios.delete(endpoint)
			if (domainStatus.value === 'all') {
				domains.value = domains.value.map(domain => domain.id === id ? { ...domain, status: 'revoked' } : domain)
			} else {
				domains.value = domains.value.filter(domain => domain.id !== id)
				domainTotal.value = Math.max(0, domainTotal.value - 1)
			}
			showSuccess(t('proofing_gallery', 'Domain revoked.'))
		}
	} catch { showError(t('proofing_gallery', 'The domain action could not be completed. Check DNS and HTTPS, then try again.')) } finally { domainActionId.value = null }
}

function domainStatusLabel(status: AdminDomain['status']): string {
	return status === 'pending'
		? t('proofing_gallery', 'Pending')
		: status === 'verified' ? t('proofing_gallery', 'Verified') : t('proofing_gallery', 'Revoked')
}

watch(domainStatus, () => {
	if (category.value === 'operations') refreshDomains(false)
})
watch(domainSearchInput, value => {
	if (domainSearchTimer) clearTimeout(domainSearchTimer)
	domainSearchTimer = setTimeout(() => {
		domainSearch.value = value.trim()
		if (category.value === 'operations') refreshDomains(false)
	}, 300)
})

onMounted(() => {
	window.addEventListener('popstate', syncCategoryFromHistory)
	setCategory(category.value, 'replace')
})
onBeforeUnmount(() => {
	window.removeEventListener('popstate', syncCategoryFromHistory)
	if (domainSearchTimer) clearTimeout(domainSearchTimer)
})
</script>

<template>
	<div class="admin-settings" @input.capture="trackSetting" @change.capture="trackSetting">
		<header class="admin-settings__header">
			<div>
				<h2>{{ t('proofing_gallery', 'Proofing Gallery') }}</h2><span>{{ t('proofing_gallery', 'Set reliable defaults without losing sight of Nextcloud’s sharing rules.') }}</span>
				<!-- Two save models share this page; saying which is which up front avoids lost changes. -->
				<p class="admin-settings__save-model">
					{{ t('proofing_gallery', 'Save settings together below. Logo uploads and domain actions take effect immediately.') }}
				</p>
			</div>
		</header>
		<nav class="admin-settings__nav" :aria-label="t('proofing_gallery', 'Proofing Gallery settings')">
			<select :value="category" :aria-label="t('proofing_gallery', 'Proofing Gallery settings')" @change="setCategory(($event.target as HTMLSelectElement).value as Category)">
				<option v-for="item in categories" :key="item.id" :value="item.id">
					{{ item.label }} {{ pendingFields.some(field => field.category === item.id) ? t('proofing_gallery', 'Changed') : '' }}
				</option>
			</select>
			<button v-for="item in categories"
				:key="item.id"
				type="button"
				:aria-current="category === item.id ? 'page' : undefined"
				@click="setCategory(item.id)">
				<strong>{{ item.label }} <small v-if="pendingFields.some(field => field.category === item.id)">{{ t('proofing_gallery', 'Changed') }}</small></strong><span>{{ item.description }}</span>
			</button>
		</nav>

		<div class="admin-settings__content">
			<template v-if="category === 'general'">
				<NcSettingsSection :name="t('proofing_gallery', 'Access and features')" :description="t('proofing_gallery', 'Feature restrictions also apply to existing galleries. Turning off publishing only blocks new public links.')">
					<div class="admin-switch-list">
						<NcCheckboxRadioSwitch v-for="feature in mainFeatures"
							:key="feature[0]"
							v-model="features[feature[0]]"
							:data-setting="feature[0]"
							type="switch">
							<strong>{{ feature[1] }}</strong><small>{{ feature[2] }}</small>
						</NcCheckboxRadioSwitch>
					</div>
					<div class="admin-field-grid">
						<AdminGroupSelect v-model="settings.access.creatorGroups"
							data-setting="access.creatorGroups"
							:label="t('proofing_gallery', 'Who can create galleries')"
							:empty-label="t('proofing_gallery', 'No group chosen, so everyone may.')" />
						<AdminGroupSelect v-model="settings.access.publisherGroups"
							data-setting="access.publisherGroups"
							:label="t('proofing_gallery', 'Who can share galleries with clients')"
							:empty-label="t('proofing_gallery', 'No group chosen, so everyone may.')" />
					</div>
					<NcNoteCard type="info">
						<strong>{{ t('proofing_gallery', 'Inherited Nextcloud sharing rules') }}</strong><dl class="admin-facts">
							<div><dt>{{ t('proofing_gallery', 'Public links') }}</dt><dd>{{ draft.coreSharing.publicLinksAllowed ? t('proofing_gallery', 'Allowed') : t('proofing_gallery', 'Disabled') }}</dd></div><div><dt>{{ t('proofing_gallery', 'Link passwords') }}</dt><dd>{{ draft.coreSharing.passwordEnforced ? t('proofing_gallery', 'Required') : t('proofing_gallery', 'Optional') }}</dd></div><div><dt>{{ t('proofing_gallery', 'Public uploads') }}</dt><dd>{{ draft.coreSharing.publicUploadsAllowed ? t('proofing_gallery', 'Allowed') : t('proofing_gallery', 'Disabled') }}</dd></div>
						</dl>
					</NcNoteCard>
				</NcSettingsSection>
				<NcSettingsSection :name="t('proofing_gallery', 'Workflow features')" :description="t('proofing_gallery', 'Enable only the tools your teams actually use.')">
					<div class="admin-switch-list admin-switch-list--columns">
						<NcCheckboxRadioSwitch v-for="feature in workflowFeatures"
							:key="feature[0]"
							:model-value="feature[0] === 'annotations' && !features.comments ? false : features[feature[0]]"
							:disabled="feature[0] === 'annotations' && !features.comments"
							:data-setting="feature[0]"
							type="switch"
							@update:model-value="features[feature[0]] = Boolean($event)">
							<strong>{{ feature[1] }}</strong><small>{{ feature[0] === 'annotations' && !features.comments ? t('proofing_gallery', 'Turn on comments to use image annotations. Your preference is saved.') : feature[2] }}</small>
						</NcCheckboxRadioSwitch>
					</div>
				</NcSettingsSection>
			</template>

			<template v-else-if="category === 'defaults'">
				<NcSettingsSection :name="t('proofing_gallery', 'Defaults for new galleries')" :description="t('proofing_gallery', 'Existing galleries keep their current configuration.')">
					<div class="admin-field-grid">
						<label>{{ t('proofing_gallery', 'Purpose') }}<select v-model="settings.workflow.defaultPurpose" data-setting="workflow.defaultPurpose"><option v-for="purpose in creatablePurposes" :key="purpose" :value="purpose">{{ galleryPurposeLabels[purpose] }}</option><option v-if="settings.workflow.defaultPurpose === 'custom'" value="custom">{{ galleryPurposeLabels.custom }}</option></select></label>
						<label>{{ t('proofing_gallery', 'Client language') }}<select v-model="defaults.publicLocale" data-setting="publicLocale"><option value="auto">{{ t('proofing_gallery', 'Follow device') }}</option><option value="de">{{ t('proofing_gallery', 'German') }}</option><option value="en">{{ t('proofing_gallery', 'English') }}</option></select></label>
						<label>{{ t('proofing_gallery', 'Theme') }}<select v-model="defaults.presentation.theme" data-setting="presentation.theme"><option value="auto">{{ t('proofing_gallery', 'Follow device') }}</option><option value="light">{{ t('proofing_gallery', 'Light') }}</option><option value="dark">{{ t('proofing_gallery', 'Dark') }}</option></select></label>
						<label>{{ t('proofing_gallery', 'Layout') }}<select v-model="defaults.presentation.layout" data-setting="presentation.layout"><option value="grid">{{ t('proofing_gallery', 'Grid') }}</option><option value="masonry">{{ t('proofing_gallery', 'Masonry') }}</option><option value="list">{{ t('proofing_gallery', 'List') }}</option><option value="story">{{ t('proofing_gallery', 'Story') }}</option></select></label>
						<label>{{ t('proofing_gallery', 'Default sort') }}<select v-model="defaults.navigation.sortBy" data-setting="navigation.sortBy" name="defaultSort"><option v-for="option in mediaSortOptions()" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
						<label>{{ t('proofing_gallery', 'Sort direction') }}<select v-model="defaults.navigation.sortDirection" data-setting="navigation.sortDirection" name="defaultSortDirection"><option v-for="direction in (['asc', 'desc'] as const)" :key="direction" :value="direction">{{ sortDirectionLabel(defaults.navigation.sortBy, direction) }}</option></select></label>
						<label>{{ t('proofing_gallery', 'Thumbnail size') }}<select v-model="defaults.presentation.tileSize" data-setting="presentation.tileSize"><option value="small">{{ t('proofing_gallery', 'Small') }}</option><option value="medium">{{ t('proofing_gallery', 'Medium') }}</option><option value="large">{{ t('proofing_gallery', 'Large') }}</option></select></label>
						<label>{{ t('proofing_gallery', 'Spacing') }}<select v-model="defaults.presentation.tileGap" data-setting="presentation.tileGap"><option value="tight">{{ t('proofing_gallery', 'Tight') }}</option><option value="normal">{{ t('proofing_gallery', 'Balanced') }}</option><option value="wide">{{ t('proofing_gallery', 'Wide') }}</option></select></label>
						<label>{{ t('proofing_gallery', 'Image corners') }}<select v-model="defaults.presentation.tileRadius" data-setting="presentation.tileRadius"><option value="square">{{ t('proofing_gallery', 'Square') }}</option><option value="soft">{{ t('proofing_gallery', 'Soft') }}</option></select></label>
					</div>
				</NcSettingsSection>
				<NcSettingsSection :name="t('proofing_gallery', 'Studio branding')" :description="t('proofing_gallery', 'Accent color, studio name, contact and logo for client galleries.')">
					<div class="admin-field-grid">
						<div class="admin-accent-field">
							<label for="gallery-accent-color">{{ t('proofing_gallery', 'Accent color') }}</label>
							<span>
								<input id="gallery-accent-color"
									v-model="settings.branding.accentColor"
									data-setting="branding.accentColor"
									type="color">
								<input v-model="settings.branding.accentColor"
									type="text"
									maxlength="7"
									:aria-label="t('proofing_gallery', 'Accent color (hex)')">
							</span>
						</div>
						<StudioTextField v-model="settings.branding.studioName" data-setting="branding.studioName" :label="t('proofing_gallery', 'Studio name')" />
						<StudioTextField v-model="settings.branding.contact"
							data-setting="branding.contact"
							:label="t('proofing_gallery', 'Studio contact')"
							:helper-text="t('proofing_gallery', 'Email address or web address. Clients see it when a link no longer works or when they need their personal link.')"
							maxlength="200" />
					</div>
					<div class="admin-brand-logo">
						<img v-if="logoUrl" :src="logoUrl" :alt="t('proofing_gallery', 'Studio logo')">
						<div><strong>{{ t('proofing_gallery', 'Studio logo') }}</strong><p>{{ t('proofing_gallery', 'New galleries show this logo. Logo changes take effect immediately.') }}</p></div>
						<input ref="logoInput"
							:aria-label="t('proofing_gallery', 'Studio logo')"
							class="hidden-visually"
							tabindex="-1"
							type="file"
							accept="image/png,image/jpeg,image/webp,image/svg+xml"
							@change="uploadLogo">
						<NcButton variant="tertiary" :disabled="logoBusy" @click="logoInput?.click()">
							{{ logoUrl ? t('proofing_gallery', 'Replace') : t('proofing_gallery', 'Upload') }}
						</NcButton>
						<NcButton v-if="logoUrl"
							class="studio-button--danger"
							variant="tertiary"
							:disabled="logoBusy"
							@click="removeLogo">
							{{ t('proofing_gallery', 'Remove') }}
						</NcButton>
					</div>
					<AdminGalleryRollout :defaults-saved="!dirty" />
				</NcSettingsSection>
			</template>

			<template v-else-if="category === 'media'">
				<NcSettingsSection :name="t('proofing_gallery', 'Video delivery')" :description="t('proofing_gallery', 'Create browser-ready MP4 derivatives in bounded background jobs. Original files are never changed.')">
					<NcCheckboxRadioSwitch v-model="settings.media.videoTranscoding" data-setting="media.videoTranscoding" type="switch">
						{{ t('proofing_gallery', 'FFmpeg transcoding') }}
					</NcCheckboxRadioSwitch>
					<p v-if="concurrencyRestored" role="status">
						{{ t('proofing_gallery', 'Parallel transcodes restored to the last valid value ({value}).', { value: settings.media.transcodeConcurrency }) }}
					</p>
					<div v-if="settings.media.videoTranscoding" class="admin-field-grid">
						<StudioTextField v-model="settings.media.ffmpegPath" data-setting="media.ffmpegPath" :label="t('proofing_gallery', 'FFmpeg executable')" /><label>{{ t('proofing_gallery', 'Parallel transcodes') }}<input v-model.number="settings.media.transcodeConcurrency"
							data-setting="media.transcodeConcurrency"
							type="number"
							min="1"
							max="4"
							:aria-invalid="!!invalidLimits['media.transcodeConcurrency']"
							:aria-describedby="invalidLimits['media.transcodeConcurrency'] ? 'error-transcodes' : undefined">
							<small v-if="invalidLimits['media.transcodeConcurrency']" id="error-transcodes" role="alert">{{ invalidLimits['media.transcodeConcurrency'] }}</small></label><label>{{ t('proofing_gallery', 'Encoding preset') }}<select v-model="settings.media.transcodePreset" data-setting="media.transcodePreset"><option value="veryfast">{{ t('proofing_gallery', 'Fast') }}</option><option value="medium">{{ t('proofing_gallery', 'Balanced') }}</option><option value="slow">{{ t('proofing_gallery', 'Quality') }}</option></select></label>
					</div>
				</NcSettingsSection>
				<NcSettingsSection :name="t('proofing_gallery', 'Media search')" :description="t('proofing_gallery', 'Local metadata search stays on this server. Scene search requires explicit external transfer.')">
					<div class="admin-field-grid">
						<label>{{ t('proofing_gallery', 'Provider') }}<select v-model="settings.semantic.provider" data-setting="semantic.provider"><option value="disabled">{{ t('proofing_gallery', 'Disabled') }}</option><option value="local">{{ t('proofing_gallery', 'Local metadata') }}</option><option value="https">{{ t('proofing_gallery', 'HTTPS vision provider') }}</option></select></label><StudioTextField v-if="semanticHttps"
							v-model="settings.semantic.endpoint"
							data-setting="semantic.endpoint"
							type="url"
							:label="t('proofing_gallery', 'Provider endpoint')" /><StudioTextField v-if="settings.semantic.provider !== 'disabled'"
								v-model="settings.semantic.model"
								data-setting="semantic.model"
								:label="t('proofing_gallery', 'Model')" />
					</div><NcCheckboxRadioSwitch v-if="semanticHttps"
						v-model="settings.semantic.externalTransfer"
						data-setting="semantic.externalTransfer"
						type="switch">
						{{ t('proofing_gallery', 'Allow external preview transfer') }}
					</NcCheckboxRadioSwitch><NcButton class="studio-button--danger" variant="tertiary" @click="deleteSemanticIndex">
						{{ t('proofing_gallery', 'Delete all media search index data') }}
					</NcButton>
				</NcSettingsSection>
			</template>

			<template v-else-if="category === 'security'">
				<NcSettingsSection :name="t('proofing_gallery', 'Limits and retention')" :description="t('proofing_gallery', 'Set limits for uploads, deliveries and temporary server data.')">
					<fieldset v-for="group in limitGroups" :key="group.label" class="admin-limits">
						<legend>{{ group.label }}</legend>
						<div class="admin-field-grid admin-field-grid--numbers">
							<label v-for="field in group.fields" :key="field[0]">{{ field[1] }}<input :data-setting="field[0]"
								:value="Number.isNaN(policies[field[0]]) ? '' : scaledPolicy(field[0], field[2])"
								:aria-invalid="!!invalidLimits[field[0]]"
								:aria-describedby="invalidLimits[field[0]] ? 'error-' + field[0] : undefined"
								type="number"
								:min="field[3]"
								:max="field[4]"
								@input="setScaledPolicy(field[0], field[2], ($event.target as HTMLInputElement).value)">
								<small v-if="invalidLimits[field[0]]" :id="'error-' + field[0]" role="alert">{{ invalidLimits[field[0]] }}</small></label>
						</div>
					</fieldset>
				</NcSettingsSection>
				<NcSettingsSection :name="t('proofing_gallery', 'Public sharing')" :description="t('proofing_gallery', 'Proofing Gallery can make Nextcloud rules stricter, never weaker.')">
					<NcCheckboxRadioSwitch v-model="settings.customDomains.enabled" data-setting="customDomains.enabled" type="switch">
						{{ t('proofing_gallery', 'Allow custom domain requests') }}
					</NcCheckboxRadioSwitch><NcCheckboxRadioSwitch v-model="settings.livePush.enabled" data-setting="livePush.enabled" type="switch">
						{{ t('proofing_gallery', 'Allow uploads directly from cameras') }}
					</NcCheckboxRadioSwitch>
				</NcSettingsSection>
				<NcSettingsSection :name="t('proofing_gallery', 'Nextcloud Files Retention handoff')" :description="t('proofing_gallery', 'Optionally assign one existing system tag when an opted-in gallery is archived.')">
					<NcCheckboxRadioSwitch v-model="settings.retention.enabled" data-setting="retention.enabled" type="switch">
						{{ t('proofing_gallery', 'Allow gallery owners to opt in') }}
					</NcCheckboxRadioSwitch>
					<label v-if="settings.retention.enabled">{{ t('proofing_gallery', 'Retention system tag') }}<select v-model="settings.retention.systemTagId" data-setting="retention.systemTagId"><option value="">{{ t('proofing_gallery', 'Select a system tag') }}</option><option v-for="tag in draft.retentionConfiguration.availableTags" :key="tag.id" :value="tag.id">{{ tag.name }}</option></select></label>
					<NcNoteCard type="warning">
						{{ t('proofing_gallery', 'Proofing Gallery only assigns or removes this tag. Nextcloud Files Retention rules control any later deletion of original files.') }}
					</NcNoteCard>
				</NcSettingsSection>
			</template>

			<template v-else-if="category === 'operations'">
				<NcSettingsSection :name="t('proofing_gallery', 'System status')" :description="t('proofing_gallery', 'Start with conditions that need an administrator’s attention.')">
					<div class="admin-status-actions">
						<span>{{ refreshedAt ? t('proofing_gallery', 'Updated {time}', { time: new Date(refreshedAt).toLocaleTimeString() }) : t('proofing_gallery', 'Status from page load') }}</span>
						<NcButton variant="tertiary" :disabled="refreshing" @click="refreshStatus">
							{{ refreshing ? t('proofing_gallery', 'Refreshing…') : t('proofing_gallery', 'Refresh status') }}
						</NcButton>
					</div>
					<p v-if="statusFailed" role="alert">
						{{ t('proofing_gallery', 'Refresh failed. The status below may be out of date.') }}
						<NcButton :disabled="refreshing" @click="refreshStatus">
							{{ t('proofing_gallery', 'Try again') }}
						</NcButton>
					</p>
					<AdminHealthChecks :health="draft.health" @guide="setCategory('documentation')" />
				</NcSettingsSection>
				<NcSettingsSection :name="t('proofing_gallery', 'Custom gallery domains')" :description="t('proofing_gallery', 'Check DNS and HTTPS before approval. Domain actions take effect immediately.')">
					<div class="admin-domain-toolbar">
						<NcTextField v-model="domainSearchInput" name="proofing-domain-search" :label="t('proofing_gallery', 'Search domains, galleries or links')" />
						<label>{{ t('proofing_gallery', 'Status') }}<select v-model="domainStatus" name="proofing-domain-status">
							<option value="active">{{ t('proofing_gallery', 'Active') }}</option>
							<option value="pending">{{ t('proofing_gallery', 'Pending') }}</option>
							<option value="verified">{{ t('proofing_gallery', 'Verified') }}</option>
							<option value="revoked">{{ t('proofing_gallery', 'Revoked') }}</option>
							<option value="all">{{ t('proofing_gallery', 'All') }}</option>
						</select></label>
					</div>
					<p class="admin-domain-summary" aria-live="polite">
						{{ domainsLoading ? t('proofing_gallery', 'Loading domains…') : t('proofing_gallery', '{shown} of {total} domains', { shown: domains.length, total: domainTotal }) }}
					</p>
					<NcNoteCard v-if="domainError" type="error">
						{{ domainError }} <NcButton variant="tertiary" @click="refreshDomains(false)">
							{{ t('proofing_gallery', 'Try again') }}
						</NcButton>
					</NcNoteCard>
					<p v-else-if="domainsLoaded && !domainsLoading && !domains.length" class="admin-empty">
						{{ t('proofing_gallery', 'No custom domains requested.') }}
					</p><article v-for="domain in domains" :key="domain.id" class="admin-domain">
						<div><strong>{{ domain.domain }}</strong><span>{{ domain.galleryTitle }} · {{ domain.linkName }}</span><code>{{ domain.verificationName }} TXT {{ domain.verificationValue }}</code></div><span>{{ domainStatusLabel(domain.status) }}</span><div>
							<NcButton v-if="domain.status !== 'revoked'" :disabled="domainActionId === domain.id" @click="domainAction(domain.id, 'verify')">
								{{ t('proofing_gallery', 'Verify DNS and TLS') }}
							</NcButton><NcButton v-if="domain.status !== 'revoked'"
								class="studio-button--danger"
								variant="tertiary"
								:disabled="domainActionId === domain.id"
								@click="domainAction(domain.id, 'revoke')">
								{{ t('proofing_gallery', 'Revoke') }}
							</NcButton>
						</div>
					</article>
					<div v-if="domainCursor" class="admin-domain-pagination">
						<NcButton variant="tertiary" :disabled="domainsLoadingMore" @click="refreshDomains(true)">
							{{ domainsLoadingMore ? t('proofing_gallery', 'Loading…') : t('proofing_gallery', 'Load more') }}
						</NcButton>
					</div>
				</NcSettingsSection>
			</template>

			<template v-else>
				<NcSettingsSection :name="t('proofing_gallery', 'Administrator documentation')" :description="t('proofing_gallery', 'Operational guidance is bundled with the app and remains available offline.')">
					<AdminDocumentation />
				</NcSettingsSection>
			</template>
		</div>

		<SettingsSaveBar :visible="dirty"
			:save-label="invalidCount ? t('proofing_gallery', 'Review errors') : undefined"
			:saving="saving"
			@discard="discard"
			@save="save">
			<details class="admin-changes">
				<summary>{{ t('proofing_gallery', 'Unsaved changes') }} ({{ pendingFields.length }}) <span v-if="invalidCount" role="status"> · {{ t('proofing_gallery', 'Errors') }} ({{ invalidCount }})</span></summary>
				<div class="admin-changes__list">
					<template v-for="section in categories" :key="section.id">
						<strong v-if="pendingFields.some(field => field.category === section.id)">{{ section.label }}</strong>
						<button v-for="field in pendingFields.filter(item => item.category === section.id)"
							:key="field.key"
							type="button"
							@click="reviewChange(field)">
							{{ field.label }} <small v-if="field.change">{{ field.change }}</small>
						</button>
					</template>
				</div>
			</details>
		</SettingsSaveBar>
	</div>
</template>
