<script setup lang="ts">
import GalleryHelpTopic from './GalleryHelpTopic.vue'
import { downloadScopeLabels as scopeLabels } from '../domain/downloadScopeLabels.ts'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import { missingPublicShare, publicShareError, shareRecoveryMessage } from '../domain/publicShareRecovery.ts'
import type { ShareRecoveryChoices } from '../domain/publicShareRecovery.ts'
import PublicShareRecoveryForm from './PublicShareRecoveryForm.vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import QRCode from 'qrcode'
import { computed, onMounted, ref, watch } from 'vue'
import FeedbackPermissionFields from './FeedbackPermissionFields.vue'
import PublicLinkAccessFields from './PublicLinkAccessFields.vue'
import { inheritedLinkNavigation, inheritedLinkPermissions } from '../domain/publicLinkInheritance.ts'
import { inheritedFeedback } from '../domain/feedbackPermissions.ts'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { GalleryReviewArea, GalleryWorkspace } from '../domain/gallerySettingsOptions.ts'
import { fetchGallery, fetchPublicLinks, fetchShareAudit, makePublicLinkPrimary, requestCustomDomain, revokeCustomDomain, revokePublicLink, savePublicLink } from '../services/galleryApi.ts'
import type { Gallery, GalleryPublicLink, PublicLinkPolicy, ShareAuditItem } from '../types.ts'
import { formatDate, formatDateTime, isOverdue } from '../domain/dateFormat.ts'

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
const presetLabels: Record<string, string> = {
	presentation: t('proofing_gallery', 'Presentation'),
	selection: t('proofing_gallery', 'Selection'),
	proofing: t('proofing_gallery', 'Proofing'),
	delivery: t('proofing_gallery', 'Delivery'),
	upload: t('proofing_gallery', 'Upload'),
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
	recoveryNeeded.value = false
	recoveryNotice.value = ''
	draft.value = { ...createDraft(), name: link.name, feedbackPolicyMode: link.feedbackPolicyMode, permissionsPolicyMode: link.permissionsPolicyMode, navigationPolicyMode: link.navigationPolicyMode, startPath: link.startPath, allowedRoots: link.scopeMode === 'nodes' ? [...(link.allowedRoots ?? [])] : [], viewMode: link.viewMode, groupDepth: link.groupDepth, minOwnerRating: link.minOwnerRating, publicLocale: link.publicLocale, reviewEnabled: link.reviewEnabled, reviewDueDate: link.reviewDueDate ?? '', reviewSelectionMinimum: link.reviewSelectionMinimum, reviewSelectionMaximum: link.reviewSelectionMaximum, policy: structuredClone(link.policy) }
	editingId.value = link.id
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
	if (!window.confirm(t('proofing_gallery', 'Revoke {name}? Guests using this URL will immediately lose access.', { name: link.name }))) return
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
	const domain = window.prompt(t('proofing_gallery', 'Enter the custom domain for this link'))?.trim()
	if (!domain) return
	try {
		await requestCustomDomain(props.gallery.id, link.id, domain)
		await load()
		showSuccess(t('proofing_gallery', 'Domain requested. Add the displayed DNS TXT record, then ask an administrator to verify it.'))
	} catch { showError(t('proofing_gallery', 'The custom domain could not be requested.')) }
}

async function copyDomainRecord(link: GalleryPublicLink) {
	if (!link.customDomain) return
	await navigator.clipboard.writeText(`${link.customDomain.verificationName} TXT ${link.customDomain.verificationValue}`)
	showSuccess(t('proofing_gallery', 'DNS verification record copied.'))
}

async function removeDomain(link: GalleryPublicLink) {
	if (!link.customDomain || !window.confirm(t('proofing_gallery', 'Revoke this custom domain? The standard gallery link remains available.'))) return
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
				{{ t('proofing_gallery', 'Give every audience its own URL, permissions and folder scope. No password or token is written to the audit log.') }}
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
					<div><strong>{{ link.name }}</strong><span v-if="link.primary">{{ t('proofing_gallery', 'PRIMARY') }}</span></div><small>{{ link.status === 'active' ? (link.expired ? t('proofing_gallery', 'Expired') : t('proofing_gallery', 'Active')) : link.status === 'suspended' ? t('proofing_gallery', 'Suspended') : t('proofing_gallery', 'Revoked') }}</small>
				</div>
				<p>{{ link.viewMode === 'recursive' ? t('proofing_gallery', 'Recursive') : t('proofing_gallery', 'Folder view') }} · {{ link.scopeMode === 'empty' ? t('proofing_gallery', 'No folders shared') : link.allowedRoots?.length ? link.allowedRoots.map(root => root || t('proofing_gallery', 'Gallery root')).join(' + ') : (link.startPath || t('proofing_gallery', 'Gallery root')) }} · {{ downloadScopeLabels[link.policy.downloadScope] }}</p>
				<p>{{ link.feedbackPolicyMode === 'inherit' ? t('proofing_gallery', 'Feedback permissions follow the gallery.') : t('proofing_gallery', 'This link has its own feedback permissions.') }}</p>
				<p v-if="link.expiresAt">
					{{ t('proofing_gallery', 'Expires {date}', { date: formatDate(link.expiresAt) }) }}
				</p>
				<p v-if="link.policy.upload">
					{{ t('proofing_gallery', 'Guests can send files to the gallery inbox.') }}
				</p>
				<p>{{ t('proofing_gallery', 'Permissions: {permissions} · Navigation: {navigation}', { permissions: link.permissionsPolicyMode === 'inherit' ? t('proofing_gallery', 'Gallery default') : t('proofing_gallery', 'Custom'), navigation: link.navigationPolicyMode === 'inherit' ? t('proofing_gallery', 'Gallery default') : t('proofing_gallery', 'Custom') }) }}</p>
				<p v-if="link.reviewEnabled" class="link-card__review">
					{{ t('proofing_gallery', 'Review round {round}: {status}', { round: link.review.current?.round ?? 1, status: reviewStatusLabels[link.review.current?.status ?? 'awaiting_feedback'] ?? link.review.current?.status ?? '' }) }}<template v-if="link.reviewDueDate">
						· {{ t('proofing_gallery', 'Due {date}', { date: formatDate(link.reviewDueDate) }) }}<strong v-if="(link.review.current?.status ?? 'awaiting_feedback') === 'awaiting_feedback' && isOverdue(link.reviewDueDate)" class="link-card__overdue"> · {{ t('proofing_gallery', 'Overdue') }}</strong>
					</template>
				</p>
				<NcButton v-if="link.reviewEnabled && settings.mode === 'collaboration'"
					variant="tertiary"
					@click="emit('navigate', 'review', link.id)">
					{{ t('proofing_gallery', 'Open review round') }}
				</NcButton>
				<NcButton v-if="link.policy.selections && settings.mode === 'collaboration' && gallery.permissions.role === 'owner'"
					variant="tertiary"
					@click="emit('navigate', 'review', link.id, 'selections')">
					{{ t('proofing_gallery', 'View selections from this link') }}
				</NcButton>
				<NcButton v-if="link.policy.upload && settings.mode === 'collaboration'"
					variant="tertiary"
					@click="emit('navigate', 'review', link.id, 'inbox')">
					{{ t('proofing_gallery', 'View uploads from this link') }}
				</NcButton>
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
				<p v-if="link.status === 'suspended' && link.scopeMode === 'empty'">
					{{ t('proofing_gallery', 'Folder access is disabled. Choose valid folders to reactivate this link.') }}
					<NcButton v-if="gallery.status !== 'archived'" variant="tertiary" @click="edit(link)">
						{{ t('proofing_gallery', 'Repair folder access') }}
					</NcButton>
					<NcButton v-if="!link.primary && gallery.status !== 'archived'" variant="error" @click="revoke(link)">
						{{ t('proofing_gallery', 'Revoke') }}
					</NcButton>
				</p>
				<div v-if="link.status === 'active'" class="link-card__actions">
					<NcButton v-if="!link.expired" variant="tertiary" @click="copy(link)">
						{{ t('proofing_gallery', 'Copy') }}
					</NcButton>
					<NcButton v-if="!link.expired" variant="tertiary" @click="showQr(link)">
						{{ t('proofing_gallery', 'QR code') }}
					</NcButton>
					<a v-if="!link.expired" :href="`mailto:?subject=${encodeURIComponent(gallery.title)}&body=${encodeURIComponent(link.url)}`">{{ t('proofing_gallery', 'Email') }}</a>
					<NcButton variant="tertiary" @click="edit(link)">
						{{ t('proofing_gallery', 'Edit') }}
					</NcButton>
					<NcButton v-if="!link.customDomain" variant="tertiary" @click="addDomain(link)">
						{{ t('proofing_gallery', 'Custom domain') }}
					</NcButton>
					<NcButton v-if="!link.primary" variant="tertiary" @click="makePrimary(link)">
						{{ t('proofing_gallery', 'Make primary') }}
					</NcButton>
					<NcButton v-if="!link.primary" variant="error" @click="revoke(link)">
						{{ t('proofing_gallery', 'Revoke') }}
					</NcButton>
				</div>
			</article>
		</div>

		<p v-if="recoveryNotice" role="status">
			{{ recoveryNotice }}
		</p>
		<PublicShareRecoveryForm v-if="recoveryNeeded && editingId !== null"
			:busy="saving"
			@confirm="save"
			@cancel="recoveryNeeded = false" />
		<form v-if="editingId !== null" class="link-editor" @submit.prevent="save()">
			<h4>{{ editingId === 'new' ? t('proofing_gallery', 'Create client link') : t('proofing_gallery', 'Edit client link') }}</h4>
			<div class="link-editor__grid">
				<label><span>{{ t('proofing_gallery', 'Link name') }}</span><input v-model="draft.name"
					name="linkName"
					required
					maxlength="120"></label>
				<label><span>{{ t('proofing_gallery', 'Permission preset') }}</span><select v-model="draft.preset" name="linkPreset" @change="applyPreset(draft.preset)"><option v-for="(_, name) in presets" :key="name" :value="name">{{ presetLabels[name] ?? name }}</option></select></label>
				<label><span>{{ t('proofing_gallery', 'Start folder') }}</span><input v-model="draft.startPath" name="linkStartPath" :placeholder="t('proofing_gallery', 'Client / Finals')"></label>
				<label><span>{{ t('proofing_gallery', 'Minimum owner rating') }}</span><select v-model.number="draft.minOwnerRating" name="linkMinRating"><option v-for="rating in 6" :key="rating - 1" :value="rating - 1">{{ rating - 1 }} ★</option></select></label>
				<label><span>{{ t('proofing_gallery', 'Public language') }}</span><select v-model="draft.publicLocale" name="linkLocale"><option :value="null">{{ t('proofing_gallery', 'Gallery default') }}</option><option value="de">{{ t('proofing_gallery', 'German') }}</option><option value="en">{{ t('proofing_gallery', 'English') }}</option></select></label>
				<label><span>{{ t('proofing_gallery', 'Password') }}</span><input v-model="draft.password"
					name="linkPassword"
					type="password"
					autocomplete="new-password"></label>
				<label><span>{{ t('proofing_gallery', 'Expires on') }}</span><input v-model="draft.expiresAt" name="linkExpiry" type="date"></label>
				<label class="link-editor__review"><span>{{ t('proofing_gallery', 'Review round') }}</span><span><input v-model="draft.reviewEnabled" name="reviewEnabled" type="checkbox"> {{ t('proofing_gallery', 'Let guests submit this link for approval') }}</span></label>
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

			<div class="link-editor__actions">
				<NcButton type="submit" variant="primary" :disabled="saving">
					{{ saving ? t('proofing_gallery', 'Saving…') : t('proofing_gallery', 'Save link') }}
				</NcButton><NcButton type="button" variant="tertiary" @click="editingId = null">
					{{ t('proofing_gallery', 'Cancel') }}
				</NcButton>
			</div>
		</form>

		<div v-if="qrData" class="link-qr">
			<img :src="qrData" :alt="t('proofing_gallery', 'QR code for the selected client link')"><div>
				<strong>{{ t('proofing_gallery', 'Ready to scan') }}</strong><a :href="qrUrl" target="_blank">{{ qrUrl }}</a><NcButton variant="tertiary" @click="qrData = ''">
					{{ t('proofing_gallery', 'Close') }}
				</NcButton>
			</div>
		</div>
		<details class="link-audit">
			<summary>{{ t('proofing_gallery', 'Access audit') }} <span>{{ audit.length }}/{{ auditTotal }}</span></summary><p v-if="!audit.length">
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

.link-cards article { display: grid; gap: 12px; min-width: 0; padding: 16px; border: 1px solid var(--color-border); border-top: 4px solid var(--color-primary-element); background: var(--color-main-background); }

.link-cards article.is-revoked { opacity: .55; border-top-color: var(--color-text-maxcontrast); }

.link-card__overdue { color: var(--color-warning-text); }

.link-card__top, .link-card__top > div, .link-card__actions { display: flex; align-items: center; gap: 8px; }

.link-card__top { justify-content: space-between; }

.link-card__top span { padding: 3px 6px; background: var(--color-primary-element-light); color: var(--color-primary-element-light-text); border-radius: 4px; font-size: 12px; font-weight: 800; }

.link-cards p { margin: 0; overflow-wrap: anywhere; color: var(--color-text-maxcontrast); font-size: 12px; }

.link-card__actions { flex-wrap: wrap; }

.link-card__actions a { padding: 7px 10px; color: var(--color-main-text); }

.link-domain { display: grid; gap: 8px; padding: 11px; border-radius: 10px; background: color-mix(in srgb, var(--color-primary-element) 9%, var(--color-background-dark)); }

.link-domain > div { display: grid; gap: 2px; }

.link-domain span { color: var(--color-text-maxcontrast); font-size: 12px; }

.link-domain code { overflow-wrap: anywhere; font-size: 11px; }

.link-domain[data-status="verified"] { border-color: var(--studio-success, var(--color-success)); }

.link-editor { display: grid; gap: 16px; padding: 20px; border: 2px solid var(--color-primary-element); background: var(--color-background-dark); }

.link-editor h4 { margin: 0; font-size: 20px; }

.link-editor__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }

.link-editor label { display: grid; gap: 5px; min-width: 0; font-size: 12px; }

.link-editor :is(input,select) { box-sizing: border-box; min-height: 42px; width: 100%; padding: 8px 10px; border: 1px solid var(--color-border-maxcontrast); border-radius: var(--border-radius-large); background: var(--color-main-background); color: var(--color-main-text); }

.link-editor fieldset { display: flex; flex-wrap: wrap; gap: 10px 16px; padding: 14px; border: 1px solid var(--color-border); }

.link-editor fieldset label { display: flex; align-items: center; }

.link-editor fieldset input { width: auto; min-height: 0; }

.link-editor__feedback .link-editor__feedback-mode { display: grid; width: 100%; gap: 6px; }

.link-editor__actions { display: flex; gap: 8px; }

.link-qr { display: flex; gap: 18px; padding: 18px; background: #111; color: #fff; }

.link-qr img { width: 144px; height: 144px; }

.link-qr div { display: grid; align-content: center; gap: 8px; min-width: 0; }

.link-qr a { overflow: hidden; color: #fff; text-overflow: ellipsis; }

.link-audit { padding: 14px; border: 1px solid var(--color-border); }

.link-audit summary { cursor: pointer; font-weight: 700; }

.link-audit ol { display: grid; gap: 8px; padding: 12px 0 0; margin: 0; list-style: none; }

.link-audit li { display: grid; grid-template-columns: 100px 1fr auto; gap: 10px; font-size: 12px; }

@media (max-width: 640px) { .link-manager > header { align-items: stretch; flex-direction: column; }.link-editor__grid { grid-template-columns: 1fr; }.link-qr { flex-direction: column; }.link-audit li { grid-template-columns: 80px 1fr; }.link-audit li small { grid-column: 1 / -1; } }
</style>
