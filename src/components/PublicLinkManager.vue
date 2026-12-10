<script setup lang="ts">
import GalleryHelpTopic from './GalleryHelpTopic.vue'
import { downloadScopeLabels as scopeLabels } from '../domain/downloadScopeLabels.ts'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { n, t } from '@nextcloud/l10n'
import { missingPublicShare, publicShareError, shareRecoveryMessage } from '../domain/publicShareRecovery.ts'
import type { ShareRecoveryChoices } from '../domain/publicShareRecovery.ts'
import PublicShareRecoveryForm from './PublicShareRecoveryForm.vue'
import { confirmAction, promptText } from '../services/confirmAction.ts'
import { pickGalleryFolder } from '../services/galleryFolderPicker.ts'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcModal from '@nextcloud/vue/components/NcModal'
import ArrowRightIcon from 'vue-material-design-icons/ArrowRight.vue'
import CalendarClockIcon from 'vue-material-design-icons/CalendarClock.vue'
import ContentCopyIcon from 'vue-material-design-icons/ContentCopy.vue'
import DownloadIcon from 'vue-material-design-icons/Download.vue'
import LockOpenVariantOutlineIcon from 'vue-material-design-icons/LockOpenVariantOutline.vue'
import LockOutlineIcon from 'vue-material-design-icons/LockOutline.vue'
import PencilIcon from 'vue-material-design-icons/Pencil.vue'
import PinIcon from 'vue-material-design-icons/Pin.vue'
import UploadIcon from 'vue-material-design-icons/Upload.vue'
import GalleryActionsMenu from './GalleryActionsMenu.vue'
import QRCode from 'qrcode'
import { computed, onMounted, ref, watch } from 'vue'
import FeedbackPermissionFields from './FeedbackPermissionFields.vue'
import PublicLinkAccessFields from './PublicLinkAccessFields.vue'
import { inheritedLinkNavigation, inheritedLinkPermissions } from '../domain/publicLinkInheritance.ts'
import { feedbackBlock, feedbackFeatures, feedbackLabels, inheritedFeedback } from '../domain/feedbackPermissions.ts'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { GalleryReviewArea, GalleryWorkspace } from '../domain/gallerySettingsOptions.ts'
import { fetchGallery, fetchPublicLinks, fetchShareAudit, makePublicLinkPrimary, requestCustomDomain, revokeCustomDomain, revokePublicLink, savePublicLink } from '../services/galleryApi.ts'
import type { Gallery, GalleryPublicLink, PublicLinkPolicy, ShareAuditItem } from '../types.ts'
import { formatDate, formatDateTime, isOverdue } from '../domain/dateFormat.ts'
import { galleryKindLabels } from '../domain/galleryKind.ts'

const recoveryNeeded = ref(false)
const recoveryNotice = ref('')
const props = defineProps<{ gallery: Gallery; settings: GallerySettings; focusedLinkId?: number | null; saveGallerySettings?: () => Promise<boolean> }>()
const emit = defineEmits<{ 'gallery-updated': [gallery: Gallery]; navigate: [workspace: GalleryWorkspace, linkId?: number, area?: GalleryReviewArea] }>()
const links = ref<GalleryPublicLink[]>([])
const presets = ref<Record<string, PublicLinkPolicy>>({})
const audit = ref<ShareAuditItem[]>([])
const auditTotal = ref(0)
const auditCursor = ref<string | null>(null)
const auditLoadingMore = ref(false)
const loading = ref(true)
const loadFailed = ref(false)
const saving = ref(false)
const editingId = ref<number | null | 'new'>(null)
const qrUrl = ref('')
const qrData = ref('')
const downloadScopeLabels = scopeLabels()

function linkState(link: GalleryPublicLink): 'active' | 'expired' | 'missing' | 'suspended' | 'revoked' {
	if (link.status === 'active' && link.shareMissing) return 'missing'
	if (link.status === 'active') return link.expired ? 'expired' : 'active'
	return link.status
}

function linkStateLabel(link: GalleryPublicLink): string {
	return {
		active: t('proofing_gallery', 'Active'),
		expired: t('proofing_gallery', 'Expired'),
		missing: t('proofing_gallery', 'Not reachable'),
		suspended: t('proofing_gallery', 'Suspended'),
		revoked: t('proofing_gallery', 'Revoked'),
	}[linkState(link)]
}

function displayUrl(url: string): string {
	return url.replace(/^https?:\/\//, '').replace(/\/$/, '')
}

function customizedAreas(link: GalleryPublicLink): string {
	const areas = [
		link.feedbackPolicyMode === 'custom' ? t('proofing_gallery', 'feedback') : null,
		link.permissionsPolicyMode === 'custom' ? t('proofing_gallery', 'permissions') : null,
		link.navigationPolicyMode === 'custom' ? t('proofing_gallery', 'navigation') : null,
	].filter((area): area is string => area !== null)
	return areas.length === 0
		? t('proofing_gallery', 'Follows the gallery settings')
		: t('proofing_gallery', 'Own settings for {areas}', { areas: areas.join(', ') })
}
const presetLabels: Record<string, string> = {
	presentation: t('proofing_gallery', 'View only'),
	selection: galleryKindLabels.selection,
	proofing: galleryKindLabels.proofing,
	delivery: galleryKindLabels.delivery,
	upload: galleryKindLabels.uploads,
}
const reviewStatusLabels: Record<string, string> = {
	awaiting_feedback: t('proofing_gallery', 'Review open'),
	submitted: t('proofing_gallery', 'Submitted for approval'),
	changes_requested: t('proofing_gallery', 'Changes requested'),
	approved: t('proofing_gallery', 'Approved'),
}
const draft = ref(createDraft())
const editingPrimary = computed(() => links.value.some(link => link.id === editingId.value && link.primary))
const feedbackPermissions = computed(() => draft.value.feedbackPolicyMode === 'inherit' ? inheritedFeedback(props.settings) : draft.value.policy)
const inheritsEverything = computed(() => editingPrimary.value && draft.value.feedbackPolicyMode === 'inherit' && draft.value.permissionsPolicyMode === 'inherit' && draft.value.navigationPolicyMode === 'inherit')
/** One line that says what the collapsed feedback, download and navigation settings amount to. */
const advancedSummary = computed(() => {
	if (inheritsEverything.value) return t('proofing_gallery', 'Follows the gallery settings')
	const labels = feedbackLabels()
	const feedback = feedbackFeatures
		.filter(feature => feedbackPermissions.value[feature] && feedbackBlock(feature, props.settings, props.gallery.availableCapabilities, feedbackPermissions.value) === null)
		.map(feature => labels[feature])
	const permissions = draft.value.permissionsPolicyMode === 'inherit' && editingPrimary.value ? inheritedLinkPermissions(props.settings) : draft.value.policy
	const navigation = draft.value.navigationPolicyMode === 'inherit' && editingPrimary.value ? inheritedLinkNavigation(props.settings) : { viewMode: draft.value.viewMode }
	return [
		feedback.length ? feedback.join(', ') : t('proofing_gallery', 'No client feedback'),
		scopeLabels()[permissions.downloadScope],
		navigation.viewMode === 'recursive' ? t('proofing_gallery', 'All photos incl. subfolders') : t('proofing_gallery', 'Folder view'),
	].join(' · ')
})
// A new link starts collapsed; an existing link that differs from the gallery opens so its own settings are visible.
const advancedOpen = computed(() => editingId.value !== 'new' && editingPrimary.value && !inheritsEverything.value)

function createDraft() {
	return {
		name: '',
		preset: 'presentation',
		feedbackPolicyMode: 'custom' as 'inherit' | 'custom',
		permissionsPolicyMode: 'custom' as 'inherit' | 'custom',
		navigationPolicyMode: 'custom' as 'inherit' | 'custom',
		startPath: '',
		allowedRoots: [] as string[],
		viewMode: 'folder' as 'folder' | 'recursive',
		groupDepth: 1,
		minOwnerRating: 0,
		publicLocale: null as 'en' | 'de' | null,
		reviewEnabled: ['selection', 'proofing'].includes(props.gallery.purpose),
		reviewDueDate: '',
		reviewSelectionMinimum: null as number | null,
		reviewSelectionMaximum: null as number | null,
		password: '',
		expiresAt: '',
		policy: ({ view: true, likes: false, colors: false, comments: false, annotations: false, selections: false, ratings: false, pick: false, upload: false, export: false, metadata: false, downloadScope: 'none' }) as PublicLinkPolicy,
	}
}

async function load() {
	loading.value = true
	loadFailed.value = false
	try {
		const [linkData, auditData] = await Promise.all([fetchPublicLinks(props.gallery.id), fetchShareAudit(props.gallery.id)])
		links.value = linkData.items
		presets.value = linkData.presets
		audit.value = auditData.items
		auditTotal.value = auditData.total
		auditCursor.value = auditData.nextCursor
	} catch { loadFailed.value = true } finally { loading.value = false }
}

const linkSection = ref<HTMLElement | null>(null)
watch([() => props.focusedLinkId, loading], ([linkId, pending]) => {
	if (!linkId || pending || loadFailed.value) return
	linkSection.value?.querySelector<HTMLElement>(`[data-client-link-id="${linkId}"]`)?.focus()
}, { flush: 'post' })

function startNew() {
	recoveryNeeded.value = false
	draft.value = createDraft()
	applyPreset('presentation')
	editingId.value = 'new'
}

function edit(link: GalleryPublicLink) {
	recoveryNeeded.value = link.shareMissing === true
	recoveryNotice.value = ''
	draft.value = { ...createDraft(), preset: matchingPreset(link.policy), expiresAt: link.expiresAt ?? '', name: link.name, feedbackPolicyMode: link.feedbackPolicyMode, permissionsPolicyMode: link.permissionsPolicyMode, navigationPolicyMode: link.navigationPolicyMode, startPath: link.startPath, allowedRoots: link.scopeMode === 'nodes' ? [...(link.allowedRoots ?? [])] : [], viewMode: link.viewMode, groupDepth: link.groupDepth, minOwnerRating: link.minOwnerRating, publicLocale: link.publicLocale, reviewEnabled: link.reviewEnabled, reviewDueDate: link.reviewDueDate ?? '', reviewSelectionMinimum: link.reviewSelectionMinimum, reviewSelectionMaximum: link.reviewSelectionMaximum, policy: structuredClone(link.policy) }
	editingId.value = link.id
}

function matchingPreset(policy: PublicLinkPolicy): string {
	const keys = Object.keys(policy) as (keyof PublicLinkPolicy)[]
	return Object.entries(presets.value).find(([, preset]) => keys.every(key => preset[key] === policy[key]))?.[0] ?? 'custom'
}

function applyPreset(name: string) {
	draft.value.preset = name
	if (presets.value[name]) draft.value.policy = structuredClone(presets.value[name])
	draft.value.feedbackPolicyMode = 'custom'
	draft.value.permissionsPolicyMode = 'custom'
}

function updatePermission(key: Exclude<keyof PublicLinkPolicy, 'view' | 'downloadScope'>, value: boolean) {
	draft.value.policy[key] = value
	if (key === 'comments' && !value) draft.value.policy.annotations = false
}

function setFeedbackMode(mode: 'inherit' | 'custom') {
	if (draft.value.feedbackPolicyMode === 'inherit' && mode === 'custom') draft.value.policy = { ...draft.value.policy, ...inheritedFeedback(props.settings) }
	draft.value.feedbackPolicyMode = mode
}

function configuredDraft() {
	return { ...draft.value, ...(draft.value.navigationPolicyMode === 'inherit' ? inheritedLinkNavigation(props.settings) : {}),
		policy: { ...draft.value.policy, ...feedbackPermissions.value, ...(draft.value.permissionsPolicyMode === 'inherit' ? inheritedLinkPermissions(props.settings) : {}) } }
}

async function save(choices?: ShareRecoveryChoices) {
	if (recoveryNeeded.value && !choices) return
	saving.value = true
	try {
		if (props.saveGallerySettings && !await props.saveGallerySettings()) return
		const link = await savePublicLink(props.gallery.id, editingId.value === 'new' ? null : editingId.value as number, {
			...configuredDraft(), reviewDueDate: draft.value.reviewDueDate || null, password: draft.value.password || null, expiresAt: draft.value.expiresAt || null, ...choices,
		})
		links.value = editingId.value === 'new' ? [...links.value, link] : links.value.map(item => item.id === link.id ? link : item)
		editingId.value = null
		recoveryNeeded.value = false
		recoveryNotice.value = shareRecoveryMessage(link.recovery) ?? ''
		if (link.primary) emit('gallery-updated', await fetchGallery(props.gallery.id))
		showSuccess(recoveryNotice.value || t('proofing_gallery', 'Public link saved.'))
	} catch (error) {
		if (missingPublicShare(error)) recoveryNeeded.value = true
		else showError(publicShareError(error, t('proofing_gallery', 'The public link could not be saved. Check its scope and permissions.')))
	} finally { saving.value = false }
}

async function makePrimary(link: GalleryPublicLink) {
	try {
		await makePublicLinkPrimary(props.gallery.id, link.id)
		links.value = (await fetchPublicLinks(props.gallery.id)).items
		emit('gallery-updated', await fetchGallery(props.gallery.id))
		showSuccess(t('proofing_gallery', 'Primary link changed.'))
	} catch { showError(t('proofing_gallery', 'The primary link could not be changed.')) }
}

async function revoke(link: GalleryPublicLink) {
	if (!await confirmAction({
		name: t('proofing_gallery', 'Revoke “{name}”?', { name: link.name }),
		message: t('proofing_gallery', 'Guests using this link lose access immediately. A revoked link cannot be turned back on; create a new link instead.'),
		confirmLabel: t('proofing_gallery', 'Revoke link'),
		destructive: true,
	})) return
	try {
		const updated = await revokePublicLink(props.gallery.id, link.id)
		links.value = links.value.map(item => item.id === updated.id ? updated : item)
		const auditPage = await fetchShareAudit(props.gallery.id)
		audit.value = auditPage.items; auditTotal.value = auditPage.total; auditCursor.value = auditPage.nextCursor
	} catch { showError(t('proofing_gallery', 'The public link could not be revoked.')) }
}

async function loadMoreAudit() {
	if (!auditCursor.value || auditLoadingMore.value) return
	auditLoadingMore.value = true
	try {
		const page = await fetchShareAudit(props.gallery.id, auditCursor.value)
		audit.value.push(...page.items); auditTotal.value = page.total; auditCursor.value = page.nextCursor
	} catch { showError(t('proofing_gallery', 'Access audit could not be loaded.')) } finally { auditLoadingMore.value = false }
}

async function showQr(link: GalleryPublicLink) {
	qrUrl.value = link.url
	qrData.value = await QRCode.toDataURL(link.url, { width: 360, margin: 2 })
}

async function copy(link: GalleryPublicLink) {
	await navigator.clipboard.writeText(link.url)
	showSuccess(t('proofing_gallery', 'Gallery link copied.'))
}

async function addDomain(link: GalleryPublicLink) {
	const domain = await promptText({
		name: t('proofing_gallery', 'Add a custom domain'),
		message: t('proofing_gallery', 'After the request you get a DNS TXT record to add at your domain provider. An administrator then verifies it.'),
		inputLabel: t('proofing_gallery', 'Domain'),
		inputPlaceholder: 'photos.example.com',
		confirmLabel: t('proofing_gallery', 'Request domain'),
	})
	if (!domain) return
	try {
		await requestCustomDomain(props.gallery.id, link.id, domain)
		await load()
		showSuccess(t('proofing_gallery', 'Domain requested. Add the displayed DNS TXT record, then ask an administrator to verify it.'))
	} catch { showError(t('proofing_gallery', 'The custom domain could not be requested.')) }
}

async function chooseStartFolder() {
	const pick = await pickGalleryFolder(props.gallery, t('proofing_gallery', 'Choose start folder'), draft.value.startPath)
	if (pick.status === 'picked') draft.value.startPath = pick.path
	else if (pick.status === 'outside') showError(t('proofing_gallery', 'Choose a folder inside this gallery.'))
}

async function copyDomainRecord(link: GalleryPublicLink) {
	if (!link.customDomain) return
	await navigator.clipboard.writeText(`${link.customDomain.verificationName} TXT ${link.customDomain.verificationValue}`)
	showSuccess(t('proofing_gallery', 'DNS verification record copied.'))
}

async function removeDomain(link: GalleryPublicLink) {
	if (!link.customDomain || !await confirmAction({
		name: t('proofing_gallery', 'Remove the custom domain?'),
		message: t('proofing_gallery', 'The gallery is no longer reachable at {domain}. The standard gallery link keeps working.', { domain: link.customDomain.domain }),
		confirmLabel: t('proofing_gallery', 'Remove domain'),
		destructive: true,
	})) return
	try {
		await revokeCustomDomain(props.gallery.id, link.customDomain.id)
		await load()
		showSuccess(t('proofing_gallery', 'Custom domain revoked.'))
	} catch { showError(t('proofing_gallery', 'The custom domain could not be revoked.')) }
}

onMounted(load)
</script>

<template>
	<section ref="linkSection" class="link-manager" aria-labelledby="client-links-title">
		<header>
			<p class="link-manager__lead">
				{{ t('proofing_gallery', 'Give every audience its own link, with its own permissions and folders.') }}
			</p>
			<NcButton variant="primary" :disabled="loading" @click="startNew">
				{{ t('proofing_gallery', 'New client link') }}
			</NcButton>
		</header>
		<GalleryHelpTopic topic="expiry" />
		<div v-if="loading" role="status">
			{{ t('proofing_gallery', 'Loading…') }}
		</div>
		<div v-else-if="loadFailed" role="alert">
			{{ t('proofing_gallery', 'Public links could not be loaded.') }}
			<NcButton variant="tertiary" @click="load">
				{{ t('proofing_gallery', 'Try again') }}
			</NcButton>
		</div>
		<div v-else class="link-cards">
			<article v-for="link in links"
				:key="link.id"
				:class="{ 'is-revoked': link.status === 'revoked' }"
				:data-client-link-id="link.id"
				:aria-label="link.name"
				tabindex="-1">
				<div class="link-card__top">
					<h3>{{ link.name }}</h3>
					<span v-if="link.primary" class="link-card__primary"><PinIcon :size="14" aria-hidden="true" />{{ t('proofing_gallery', 'Primary link') }}</span>
					<span class="link-card__status" :data-status="linkState(link)">{{ linkStateLabel(link) }}</span>
				</div>
				<div v-if="link.status !== 'revoked'" class="link-card__url">
					<a :href="link.url" target="_blank" rel="noopener noreferrer">{{ displayUrl(link.url) }}</a>
					<NcButton v-if="link.status === 'active' && !link.expired && !link.shareMissing" variant="secondary" @click="copy(link)">
						<template #icon>
							<ContentCopyIcon :size="18" />
						</template>
						{{ t('proofing_gallery', 'Copy link') }}
					</NcButton>
				</div>
				<ul class="link-card__facts" :aria-label="t('proofing_gallery', 'Access for this link')">
					<li :data-tone="link.passwordProtected ? 'safe' : 'open'">
						<LockOutlineIcon v-if="link.passwordProtected" :size="16" aria-hidden="true" /><LockOpenVariantOutlineIcon v-else :size="16" aria-hidden="true" />
						{{ link.passwordProtected ? t('proofing_gallery', 'Password protected') : t('proofing_gallery', 'No password') }}
					</li>
					<li v-if="link.shareMissing" data-tone="warning">
						<CalendarClockIcon :size="16" aria-hidden="true" />{{ t('proofing_gallery', 'Expired or removed') }}
					</li>
					<li v-else :data-tone="link.expired ? 'warning' : undefined">
						<CalendarClockIcon :size="16" aria-hidden="true" />
						{{ link.expiresAt ? (link.expired ? t('proofing_gallery', 'Expired {date}', { date: formatDate(link.expiresAt) }) : t('proofing_gallery', 'Expires {date}', { date: formatDate(link.expiresAt) })) : t('proofing_gallery', 'No expiry date') }}
					</li>
					<li><DownloadIcon :size="16" aria-hidden="true" />{{ downloadScopeLabels[link.policy.downloadScope] }}</li>
					<li v-if="link.policy.upload">
						<UploadIcon :size="16" aria-hidden="true" />{{ t('proofing_gallery', 'Guest uploads') }}
					</li>
				</ul>
				<p class="link-card__meta">
					{{ link.scopeMode === 'empty' ? t('proofing_gallery', 'No folders shared') : link.allowedRoots?.length ? link.allowedRoots.map(root => root || t('proofing_gallery', 'Main folder')).join(' + ') : (link.startPath || t('proofing_gallery', 'Main folder')) }}
					· {{ link.viewMode === 'recursive' ? t('proofing_gallery', 'Includes subfolders') : t('proofing_gallery', 'Folder view') }}
					· {{ customizedAreas(link) }}
				</p>
				<p v-if="link.reviewEnabled" class="link-card__review">
					{{ t('proofing_gallery', 'Review round {round}: {status}', { round: link.review.current?.round ?? 1, status: reviewStatusLabels[link.review.current?.status ?? 'awaiting_feedback'] ?? link.review.current?.status ?? '' }) }}<template v-if="link.reviewDueDate">
						· {{ t('proofing_gallery', 'Due {date}', { date: formatDate(link.reviewDueDate) }) }}<strong v-if="(link.review.current?.status ?? 'awaiting_feedback') === 'awaiting_feedback' && isOverdue(link.reviewDueDate)" class="link-card__overdue"> · {{ t('proofing_gallery', 'Overdue') }}</strong>
					</template>
				</p>
				<nav v-if="settings.mode === 'collaboration' && (link.reviewEnabled || link.policy.selections || link.policy.upload)" class="link-card__jumps" :aria-label="t('proofing_gallery', 'Results from this link')">
					<button v-if="link.reviewEnabled" type="button" @click="emit('navigate', 'review', link.id)">
						{{ t('proofing_gallery', 'Review round') }}<ArrowRightIcon :size="16" aria-hidden="true" />
					</button>
					<button v-if="link.policy.selections && gallery.permissions.role === 'owner'" type="button" @click="emit('navigate', 'review', link.id, 'selections')">
						{{ t('proofing_gallery', 'Selections') }}<ArrowRightIcon :size="16" aria-hidden="true" />
					</button>
					<button v-if="link.policy.upload" type="button" @click="emit('navigate', 'review', link.id, 'inbox')">
						{{ t('proofing_gallery', 'Uploads') }}<ArrowRightIcon :size="16" aria-hidden="true" />
					</button>
				</nav>
				<div v-if="link.customDomain" class="link-domain" :data-status="link.customDomain.status">
					<div><strong>{{ link.customDomain.domain }}</strong><span>{{ link.customDomain.status === 'verified' ? t('proofing_gallery', 'Verified HTTPS domain') : t('proofing_gallery', 'Waiting for DNS and administrator verification') }}</span></div>
					<code v-if="link.customDomain.status === 'pending'">{{ link.customDomain.verificationName }} TXT {{ link.customDomain.verificationValue }}</code>
					<NcButton v-if="link.customDomain.status === 'pending'" variant="tertiary" @click="copyDomainRecord(link)">
						{{ t('proofing_gallery', 'Copy DNS record') }}
					</NcButton>
					<NcButton variant="tertiary" @click="removeDomain(link)">
						{{ t('proofing_gallery', 'Remove domain') }}
					</NcButton>
				</div>
				<p v-if="link.shareMissing" class="link-card__repair">
					{{ t('proofing_gallery', 'Nextcloud removed this link’s share, for example after it expired. Clients see “not found” until you set it up again.') }}
					<NcButton v-if="gallery.status !== 'archived'" variant="secondary" @click="edit(link)">
						{{ t('proofing_gallery', 'Set up link again') }}
					</NcButton>
				</p>
				<p v-if="link.status === 'suspended' && link.scopeMode === 'empty'" class="link-card__repair">
					{{ t('proofing_gallery', 'Folder access is disabled. Choose valid folders to reactivate this link.') }}
					<NcButton v-if="gallery.status !== 'archived'" variant="secondary" @click="edit(link)">
						{{ t('proofing_gallery', 'Repair folder access') }}
					</NcButton>
					<NcButton v-if="!link.primary && gallery.status !== 'archived'" variant="error" @click="revoke(link)">
						{{ t('proofing_gallery', 'Revoke') }}
					</NcButton>
				</p>
				<div v-if="link.status === 'active'" class="link-card__actions">
					<NcButton variant="tertiary" @click="edit(link)">
						<template #icon>
							<PencilIcon :size="18" />
						</template>
						{{ t('proofing_gallery', 'Edit') }}
					</NcButton>
					<GalleryActionsMenu :label="t('proofing_gallery', 'More actions for {name}', { name: link.name })">
						<button v-if="!link.expired && !link.shareMissing"
							role="menuitem"
							type="button"
							@click="showQr(link)">
							{{ t('proofing_gallery', 'Show QR code') }}
						</button>
						<a v-if="!link.expired && !link.shareMissing" role="menuitem" :href="`mailto:?subject=${encodeURIComponent(gallery.title)}&body=${encodeURIComponent(link.url)}`">{{ t('proofing_gallery', 'Send by email') }}</a>
						<button v-if="!link.customDomain"
							role="menuitem"
							type="button"
							@click="addDomain(link)">
							{{ t('proofing_gallery', 'Use a custom domain') }}
						</button>
						<button v-if="!link.primary"
							role="menuitem"
							type="button"
							@click="makePrimary(link)">
							{{ t('proofing_gallery', 'Make primary link') }}
						</button>
						<button v-if="!link.primary"
							role="menuitem"
							type="button"
							data-tone="danger"
							@click="revoke(link)">
							{{ t('proofing_gallery', 'Revoke link') }}
						</button>
					</GalleryActionsMenu>
				</div>
			</article>
		</div>

		<p v-if="recoveryNotice" role="status">
			{{ recoveryNotice }}
		</p>
		<NcModal v-if="editingId !== null"
			size="large"
			label-id="link-editor-title"
			@close="editingId = null">
			<form class="link-editor" @submit.prevent="save()" @keydown.esc.prevent="editingId = null">
				<h2 id="link-editor-title" class="link-editor__title">
					{{ editingId === 'new' ? t('proofing_gallery', 'Create client link') : t('proofing_gallery', 'Edit client link') }}
				</h2>
				<PublicShareRecoveryForm v-if="recoveryNeeded"
					:busy="saving"
					@confirm="save"
					@cancel="recoveryNeeded = false" />
				<section class="link-editor__section">
					<h3>{{ t('proofing_gallery', 'Name and protection') }}</h3>
					<label><span>{{ t('proofing_gallery', 'Link name') }}</span><input v-model="draft.name"
						name="linkName"
						required
						maxlength="120"></label>
					<div class="link-editor__grid">
						<label><span>{{ t('proofing_gallery', 'Password') }}</span><input v-model="draft.password"
							name="linkPassword"
							type="password"
							autocomplete="new-password"
							:placeholder="t('proofing_gallery', 'No password')"></label>
						<label><span>{{ t('proofing_gallery', 'Expires on') }}</span><input v-model="draft.expiresAt" name="linkExpiry" type="date"></label>
					</div>
				</section>
				<section class="link-editor__section">
					<h3>{{ t('proofing_gallery', 'What clients see') }}</h3>
					<div class="link-editor__grid">
						<label><span>{{ t('proofing_gallery', 'Permission preset') }}</span><select v-model="draft.preset" name="linkPreset" @change="applyPreset(draft.preset)"><option v-if="draft.preset === 'custom'" value="custom">{{ t('proofing_gallery', 'Custom (current permissions)') }}</option><option v-for="(_, name) in presets" :key="name" :value="name">{{ presetLabels[name] ?? name }}</option></select></label>
						<label><span>{{ t('proofing_gallery', 'Client language') }}</span><select v-model="draft.publicLocale" name="linkLocale"><option :value="null">{{ t('proofing_gallery', 'Gallery default') }}</option><option value="de">{{ t('proofing_gallery', 'German') }}</option><option value="en">{{ t('proofing_gallery', 'English') }}</option></select></label>
						<div class="link-editor__folder">
							<label><span>{{ t('proofing_gallery', 'Start folder') }}</span><input v-model="draft.startPath" name="linkStartPath" :placeholder="t('proofing_gallery', 'Whole gallery')"></label>
							<NcButton v-if="gallery.source?.type === 'folder' && gallery.source.displayPath" variant="secondary" @click="chooseStartFolder">
								{{ t('proofing_gallery', 'Choose…') }}
							</NcButton>
						</div>
						<label><span>{{ t('proofing_gallery', 'Only photos you rated at least') }}</span><select v-model.number="draft.minOwnerRating" name="linkMinRating"><option :value="0">{{ t('proofing_gallery', 'All photos') }}</option><option v-for="rating in 5" :key="rating" :value="rating">{{ '★'.repeat(rating) }}</option></select></label>
					</div>
				</section>
				<section class="link-editor__section">
					<h3>{{ t('proofing_gallery', 'Review round') }}</h3>
					<div class="link-editor__grid">
						<label class="link-editor__review"><input v-model="draft.reviewEnabled" name="reviewEnabled" type="checkbox"><span>{{ t('proofing_gallery', 'Let guests submit this link for approval') }}</span></label>
						<label v-if="draft.reviewEnabled"><span>{{ t('proofing_gallery', 'Review due date') }}</span><input v-model="draft.reviewDueDate" name="reviewDueDate" type="date"></label>
						<label v-if="draft.reviewEnabled"><span>{{ t('proofing_gallery', 'Minimum selections') }}</span><input v-model.number="draft.reviewSelectionMinimum"
							name="reviewSelectionMinimum"
							type="number"
							min="0"
							max="1000"
							:placeholder="t('proofing_gallery', 'Gallery default')"></label>
						<label v-if="draft.reviewEnabled"><span>{{ t('proofing_gallery', 'Maximum selections') }}</span><input v-model.number="draft.reviewSelectionMaximum"
							name="reviewSelectionMaximum"
							type="number"
							min="0"
							max="1000"
							:placeholder="t('proofing_gallery', 'Gallery default')"></label>
					</div>
				</section>
				<details class="link-editor__advanced" :open="advancedOpen || undefined">
					<summary>
						<span>{{ t('proofing_gallery', 'Feedback, downloads and navigation') }}</span>
						<small>{{ advancedSummary }}</small>
					</summary>
					<fieldset class="link-editor__feedback">
						<legend>{{ t('proofing_gallery', 'Client feedback') }}</legend>
						<label v-if="editingPrimary" class="link-editor__feedback-mode"><span>{{ t('proofing_gallery', 'Feedback permissions') }}</span><select :value="draft.feedbackPolicyMode" name="feedbackPolicyMode" @change="setFeedbackMode(($event.target as HTMLSelectElement).value as 'inherit' | 'custom')"><option value="inherit">{{ t('proofing_gallery', 'Use gallery feedback permissions') }}</option><option value="custom">{{ t('proofing_gallery', 'Configure this link separately') }}</option></select></label>
						<FeedbackPermissionFields :settings="settings"
							:available-capabilities="gallery.availableCapabilities"
							:permissions="feedbackPermissions"
							:inherited="draft.feedbackPolicyMode === 'inherit'"
							context="link"
							@change="updatePermission" />
						<NcButton variant="tertiary" @click="emit('navigate', settings.mode === 'collaboration' ? 'review' : 'overview')">
							{{ settings.mode === 'collaboration' ? t('proofing_gallery', 'Configure gallery feedback') : t('proofing_gallery', 'Change gallery mode') }}
						</NcButton>
					</fieldset>
					<PublicLinkAccessFields v-model:policy="draft.policy"
						v-model:permissions-mode="draft.permissionsPolicyMode"
						v-model:navigation-mode="draft.navigationPolicyMode"
						v-model:view-mode="draft.viewMode"
						v-model:group-depth="draft.groupDepth"
						:settings="settings"
						:primary="editingPrimary"
						:multi-root="draft.allowedRoots.length > 0" />
				</details>

				<div class="link-editor__actions">
					<NcButton type="submit" variant="primary" :disabled="saving">
						{{ saving ? t('proofing_gallery', 'Saving…') : t('proofing_gallery', 'Save link') }}
					</NcButton><NcButton type="button" variant="tertiary" @click="editingId = null">
						{{ t('proofing_gallery', 'Cancel') }}
					</NcButton>
				</div>
			</form>
		</NcModal>

		<div v-if="qrData" class="link-qr">
			<img :src="qrData" :alt="t('proofing_gallery', 'QR code for the selected client link')"><div>
				<strong>{{ t('proofing_gallery', 'Ready to scan') }}</strong><a :href="qrUrl" target="_blank">{{ qrUrl }}</a><NcButton variant="tertiary" @click="qrData = ''">
					{{ t('proofing_gallery', 'Close') }}
				</NcButton>
			</div>
		</div>
		<details class="link-audit">
			<summary>{{ t('proofing_gallery', 'Access audit') }} <span>{{ n('proofing_gallery', '{count} entry', '{count} entries', auditTotal, { count: auditTotal }) }}</span></summary><p class="link-audit__note">
				{{ t('proofing_gallery', 'Passwords and link tokens are never written to the audit log.') }}
			</p><p v-if="!audit.length">
				{{ t('proofing_gallery', 'No audited link activity yet.') }}
			</p><ol v-else>
				<li v-for="(item, index) in audit" :key="`${item.createdAt}-${index}`">
					<strong>{{ item.event }}</strong><span>{{ item.outcome }} · {{ formatDateTime(item.createdAt) }}</span><small>{{ t('proofing_gallery', 'Link #{id}', { id: item.publicLinkId }) }}<template v-if="item.fileId"> · {{ t('proofing_gallery', 'File #{id}', { id: item.fileId }) }}</template></small>
				</li>
			</ol>
			<NcButton v-if="auditCursor"
				variant="tertiary"
				:disabled="auditLoadingMore"
				@click="loadMoreAudit">
				{{ t('proofing_gallery', 'Load older audit entries') }}
			</NcButton>
		</details>
	</section>
</template>

<style scoped>
.link-manager { display: grid; gap: 16px; padding: 24px 0; border-top: 1px solid var(--color-border); }

.link-manager > header { display: flex; align-items: center; justify-content: space-between; gap: 16px; }

.link-manager__lead { max-width: 68ch; margin: 0; color: var(--color-text-maxcontrast); }

.link-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr)); gap: 10px; }

.link-cards article { display: grid; gap: 12px; min-width: 0; padding: 16px 18px 12px; border: 1px solid var(--color-border); border-radius: 12px; background: var(--studio-surface, var(--color-main-background)); }

.link-cards article.is-revoked { opacity: .6; }

.link-card__overdue { color: var(--color-warning-text); }

.link-card__top { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }

.link-card__top h3 { margin: 0 auto 0 0; overflow-wrap: anywhere; font: var(--studio-type-subsection); }

.link-card__primary { display: inline-flex; align-items: center; gap: 4px; color: var(--color-primary-element-light-text); font-size: 12px; font-weight: 600; }

.link-card__status { padding: 2px 9px; border-radius: 999px; background: var(--color-background-dark); color: var(--color-text-maxcontrast); font-size: 12px; font-weight: 600; }

.link-card__status[data-status="active"] { background: var(--color-success); color: var(--color-success-text); }

.link-card__status:is([data-status="expired"], [data-status="missing"], [data-status="suspended"]) { background: var(--color-warning); color: var(--color-warning-text); }

.link-card__url { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 5px 5px 5px 12px; border-radius: 10px; background: var(--color-background-hover); }

.link-card__url a { flex: 1; min-width: 0; overflow: hidden; color: var(--color-main-text); text-overflow: ellipsis; white-space: nowrap; }

.link-card__url a:hover { text-decoration: underline; text-underline-offset: 3px; }

.link-card__facts { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 0; list-style: none; }

.link-card__facts li { display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px 3px 8px; border: 1px solid var(--color-border); border-radius: 999px; color: var(--color-main-text); font-size: 13px; }

.link-card__facts li[data-tone="safe"] { border-color: transparent; background: var(--color-success); color: var(--color-success-text); }

.link-card__facts li[data-tone="open"] { color: var(--color-text-maxcontrast); }

.link-card__facts li[data-tone="warning"] { border-color: transparent; background: var(--color-warning); color: var(--color-warning-text); }

.link-card__jumps { display: flex; flex-wrap: wrap; gap: 2px 16px; }

.link-card__jumps button { display: inline-flex; align-items: center; gap: 4px; min-height: 32px; padding: 0; border: 0; background: none; color: var(--color-primary-element-light-text); font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; }

.link-card__jumps button:hover { text-decoration: underline; text-underline-offset: 3px; }

.link-card__repair { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }

.link-card__actions { display: flex; justify-content: flex-end; align-items: center; gap: 4px; margin-top: 2px; padding-top: 8px; border-top: 1px solid var(--color-border); }

.link-cards p { margin: 0; overflow-wrap: anywhere; color: var(--color-text-maxcontrast); font-size: 12px; }

.link-domain { display: grid; gap: 8px; padding: 11px; border-radius: 10px; background: color-mix(in srgb, var(--color-primary-element) 9%, var(--color-background-dark)); }

.link-domain > div { display: grid; gap: 2px; }

.link-domain span { color: var(--color-text-maxcontrast); font-size: 12px; }

.link-domain code { overflow-wrap: anywhere; font-size: 11px; }

.link-domain[data-status="verified"] { border-color: var(--studio-success, var(--color-element-success)); }

.link-editor { display: grid; gap: 24px; padding: 24px 28px 0; }

.link-editor__title { margin: 0; padding-inline-end: 40px; font-size: 20px; font-weight: 650; line-height: 1.3; }

.link-editor__section { display: grid; gap: 12px; padding-top: 20px; border-top: 1px solid var(--color-border); }

.link-editor__section h3, .link-editor fieldset legend { margin: 0; font-size: 16px; font-weight: 650; }

.link-editor fieldset legend { float: inline-start; width: 100%; padding: 0; }

.link-editor label.link-editor__review { display: flex; grid-column: 1 / -1; min-height: 44px; align-items: center; gap: 10px; font-size: 14px; cursor: pointer; }

.link-editor__advanced { padding-top: 20px; border-top: 1px solid var(--color-border); }

.link-editor__advanced > summary { display: grid; gap: 2px; min-height: 44px; padding-inline-start: 24px; cursor: pointer; list-style: none; position: relative; }

.link-editor__advanced > summary::-webkit-details-marker { display: none; }

.link-editor__advanced > summary::before { position: absolute; inset: 2px auto auto 0; content: '›'; color: var(--color-text-maxcontrast); font-size: 20px; line-height: 1; transition: transform 160ms cubic-bezier(.2, .8, .2, 1); }

.link-editor__advanced[open] > summary::before { transform: rotate(90deg); }

.link-editor__advanced > summary > span { font-size: 16px; font-weight: 650; }

.link-editor__advanced > summary > small { color: var(--color-text-maxcontrast); font-size: 13px; overflow-wrap: anywhere; }

.link-editor__advanced[open] { display: grid; gap: 20px; }

@media (prefers-reduced-motion: reduce) { .link-editor__advanced > summary::before { transition: none; } }

.link-editor__folder { display: flex; min-width: 0; align-items: end; gap: 8px; }

.link-editor__folder > label { flex: 1; }

.link-editor__folder > .button-vue { min-height: 42px; }

.link-editor label.link-editor__review input { width: 18px; min-height: 0; height: 18px; margin: 0; }

.link-editor__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }

.link-editor label { display: grid; gap: 5px; min-width: 0; font-size: 12px; }

.link-editor :is(input,select) { box-sizing: border-box; min-height: 42px; width: 100%; padding: 8px 10px; border: 1px solid var(--color-border-maxcontrast); border-radius: var(--border-radius-large); background: var(--color-main-background); color: var(--color-main-text); }

.link-editor fieldset { display: flex; flex-wrap: wrap; gap: 10px 16px; margin: 0; padding: 20px 0 0; border: 0; border-top: 1px solid var(--color-border); }

.link-editor fieldset label { display: flex; align-items: center; }

.link-editor fieldset input { width: auto; min-height: 0; }

.link-editor__feedback .link-editor__feedback-mode { display: grid; width: 100%; gap: 6px; }

.link-editor__actions { position: sticky; bottom: 0; display: flex; gap: 8px; margin: 0 -28px; padding: 14px 28px; border-top: 1px solid var(--color-border); background: var(--color-main-background); }

.link-qr { display: flex; gap: 18px; padding: 18px; background: #111; color: #fff; }

.link-qr img { width: 144px; height: 144px; }

.link-qr div { display: grid; align-content: center; gap: 8px; min-width: 0; }

.link-qr a { overflow: hidden; color: #fff; text-overflow: ellipsis; }

.link-audit { padding: 14px; border: 1px solid var(--color-border); border-radius: 12px; }

.link-audit summary { cursor: pointer; font-weight: 650; }

.link-audit summary span { margin-inline-start: 6px; color: var(--color-text-maxcontrast); font-weight: 400; }

.link-audit__note { margin: 10px 0 0; color: var(--color-text-maxcontrast); font-size: 12px; }

.link-audit ol { display: grid; gap: 8px; padding: 12px 0 0; margin: 0; list-style: none; }

.link-audit li { display: grid; grid-template-columns: 100px 1fr auto; gap: 10px; font-size: 12px; }

@media (max-width: 640px) { .link-manager > header { align-items: stretch; flex-direction: column; }.link-editor__grid { grid-template-columns: 1fr; }.link-qr { flex-direction: column; }.link-audit li { grid-template-columns: 80px 1fr; }.link-audit li small { grid-column: 1 / -1; } }
</style>
