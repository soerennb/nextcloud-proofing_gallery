<script setup lang="ts">
import OwnerPhotoViewer from './OwnerPhotoViewer.vue'
import type { ViewerPhoto } from './OwnerPhotoViewer.vue'
import GalleryActionsMenu from './GalleryActionsMenu.vue'
import GalleryHelpTopic from './GalleryHelpTopic.vue'
import { showError, showSuccess } from '@nextcloud/dialogs'
import { n, t } from '../l10n.ts'
import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import NcButton from '@nextcloud/vue/components/NcButton'
import { computed, onMounted, ref, watch } from 'vue'
import { useLiveRefresh } from '../composables/useLiveRefresh.ts'

import { createReviewCalendarEvent, createReviewTalkConversation, deleteReviewTalkConversation, fetchReviewOverview, ownerPreviewUrl, registerReviewDeckCard, transitionReview } from '../services/galleryApi.ts'
import { useReviewIntegrationTargets } from '../composables/useReviewIntegrationTargets.ts'
import type { ReviewLinkOverview, ReviewOverview } from '../types.ts'
import { reviewIsOpen } from '../domain/publicGalleryStatus.ts'
import { formatDate, isOverdue } from '../domain/dateFormat.ts'

const props = defineProps<{ galleryId: number; canManageAccess?: boolean; focusedLinkId?: number | null; taskFilter?: 'reviews' | 'overdue' }>()
const viewerPhotos = ref<ViewerPhoto[]>([])
const viewerIndex = ref<number | null>(null)
function openRound(fileIds: number[], position: number) {
	viewerPhotos.value = fileIds.map((id, number) => ({ id, name: t('proofing_gallery', 'Photo {number}', { number: number + 1 }) }))
	viewerIndex.value = position
}
const emit = defineEmits<{ empty: [empty: boolean]; 'open-link-settings': [linkId?: number] }>()
const overview = ref<ReviewOverview | null>(null)
const loading = ref(true)
const busyLink = ref<number | null>(null)
const { integrations, calendar: selectedCalendar, board: selectedBoard, stack: selectedStack, load: loadIntegrations } = useReviewIntegrationTargets(() => props.galleryId)
const loadFailed = ref(false)
const enabledLinks = computed(() => overview.value?.items.filter(link => link.enabled || link.history.length) ?? [])
const reviewSection = ref<HTMLElement | null>(null)
const filter = ref<'all' | 'attention' | 'approved' | 'reviews' | 'overdue'>(props.taskFilter ?? 'all')
watch(enabledLinks, links => { emit('empty', overview.value !== null && !links.length) })
const visibleLinks = computed(() => enabledLinks.value.filter(link => {
	if (filter.value === 'reviews') return link.current?.status === 'submitted'
	if (filter.value === 'overdue') return overdue(link)
	if (filter.value === 'approved') return link.current?.status === 'approved'
	if (filter.value === 'attention') return link.linkStatus === 'active' && !link.expired && (overdue(link) || link.current?.status === 'submitted')
	return true
}))

watch([() => props.focusedLinkId, loading], ([linkId, pending]) => {
	if (!linkId || pending || loadFailed.value) return
	reviewSection.value?.querySelector<HTMLElement>(`[data-review-link-id="${linkId}"]`)?.focus()
}, { flush: 'post' })

const labels = computed(() => ({
	awaiting_feedback: t('proofing_gallery', 'Waiting for feedback'),
	submitted: t('proofing_gallery', 'Submitted for decision'),
	changes_requested: t('proofing_gallery', 'Changes requested'),
	approved: t('proofing_gallery', 'Approved'),
}))

// Client decisions arrive on their own; a failed quiet refresh keeps what is on screen.
async function refreshQuietly() {
	if (loading.value || loadFailed.value || busyLink.value !== null) return
	try { overview.value = await fetchReviewOverview(props.galleryId) } catch { /* the next tick tries again */ }
}
useLiveRefresh(refreshQuietly)

async function load() {
	loading.value = true
	loadFailed.value = false
	try {
		overview.value = await fetchReviewOverview(props.galleryId)
	} catch {
		loadFailed.value = true
	} finally { loading.value = false }
	await loadIntegrations()
}

async function addCalendar(link: ReviewLinkOverview) {
	if (!selectedCalendar.value) return
	busyLink.value = link.linkId
	try { integrations.value = await createReviewCalendarEvent(props.galleryId, link.linkId, selectedCalendar.value); showSuccess(t('proofing_gallery', 'Review deadline added to Calendar.')) } catch { showError(t('proofing_gallery', 'The Calendar event could not be created.')) } finally { busyLink.value = null }
}

async function addDeck(link: ReviewLinkOverview) {
	if (!selectedBoard.value || !selectedStack.value) return
	busyLink.value = link.linkId
	let createdCard: { boardId: number; stackId: number; cardId: number } | null = null
	try {
		const due = link.dueDate ? `${link.dueDate}T17:00:00.000Z` : null
		const { data } = await axios.post<{ id: number }>(generateUrl(`/apps/deck/api/v1.0/boards/${selectedBoard.value}/stacks/${selectedStack.value}/cards`), { title: link.name, type: 'plain', order: 999, description: t('proofing_gallery', 'Client review for gallery #{id}', { id: props.galleryId }), duedate: due }, { headers: { 'OCS-APIRequest': 'true' } })
		createdCard = { boardId: selectedBoard.value, stackId: selectedStack.value, cardId: data.id }
		integrations.value = await registerReviewDeckCard(props.galleryId, link.linkId, selectedBoard.value, selectedStack.value, data.id)
		createdCard = null
		showSuccess(t('proofing_gallery', 'Review card created in Deck.'))
	} catch {
		if (createdCard) {
			await axios.delete(generateUrl(`/apps/deck/api/v1.0/boards/${createdCard.boardId}/stacks/${createdCard.stackId}/cards/${createdCard.cardId}`), { headers: { 'OCS-APIRequest': 'true' } }).catch(() => undefined)
		}
		showError(t('proofing_gallery', 'The Deck card could not be created.'))
	} finally { busyLink.value = null }
}

function linked(linkId: number, provider: 'calendar' | 'deck' | 'talk') { return integrations.value?.links.find(item => item.linkId === linkId && item.provider === provider) }

async function toggleTalk(link: ReviewLinkOverview) {
	busyLink.value = link.linkId
	try {
		integrations.value = linked(link.linkId, 'talk')
			? await deleteReviewTalkConversation(props.galleryId, link.linkId)
			: await createReviewTalkConversation(props.galleryId, link.linkId)
		showSuccess(t('proofing_gallery', linked(link.linkId, 'talk') ? 'Private Talk room created.' : 'Talk room removed.'))
	} catch { showError(t('proofing_gallery', 'The Talk room could not be changed.')) } finally { busyLink.value = null }
}

async function transition(link: ReviewLinkOverview, action: 'approve' | 'request-changes' | 'reopen') {
	if (!link.progress) return
	busyLink.value = link.linkId
	try {
		overview.value = await transitionReview(props.galleryId, link.linkId, action, link.progress.selectionId)
		showSuccess(action === 'approve' ? t('proofing_gallery', 'Review approved.') : action === 'request-changes' ? t('proofing_gallery', 'Review reopened for changes.') : t('proofing_gallery', 'Review reopened.'))
	} catch { showError(t('proofing_gallery', 'The review state changed. Reload and try again.')) } finally { busyLink.value = null }
}

function overdue(link: ReviewLinkOverview): boolean {
	return reviewIsOpen(link.current) && isOverdue(link.dueDate)
}

function statusTone(link: ReviewLinkOverview): string {
	if (link.linkStatus !== 'active' || link.expired) return 'muted'
	if (overdue(link)) return 'warning'
	return link.current?.status ?? 'awaiting_feedback'
}

function editable(link: ReviewLinkOverview): boolean {
	return Boolean(overview.value?.canEdit && link.linkStatus === 'active' && !link.expired)
}

function missingSubmission(link: ReviewLinkOverview): boolean {
	return (link.current?.status === 'submitted' || link.current?.status === 'approved') && !link.progress
}

function hasMoreActions(link: ReviewLinkOverview): boolean {
	const available = integrations.value
	return Boolean((props.canManageAccess && link.linkStatus !== 'revoked') || linked(link.linkId, 'calendar') || linked(link.linkId, 'deck') || linked(link.linkId, 'talk')
		|| (editable(link) && ((link.current?.status === 'approved' && !missingSubmission(link)) || available?.calendar.available || available?.deck.available || available?.talk.available)))
}

function roundStatus(link: ReviewLinkOverview): string {
	if (link.linkStatus === 'revoked') return t('proofing_gallery', 'Revoked')
	if (link.linkStatus === 'suspended') return t('proofing_gallery', 'Suspended')
	if (link.expired) return t('proofing_gallery', 'Expired')
	return overdue(link) && link.current?.status === 'awaiting_feedback' ? t('proofing_gallery', 'Overdue') : labels.value[link.current?.status ?? 'awaiting_feedback']
}

onMounted(load)
</script>

<template>
	<section ref="reviewSection" class="review-panel" aria-labelledby="review-panel-title">
		<header>
			<div>
				<h2 id="review-panel-title" tabindex="-1">
					{{ t('proofing_gallery', 'Review rounds') }}
				</h2>
			</div>
			<div class="review-panel__toolbar">
				<GalleryHelpTopic topic="review" />
			</div>
		</header>
		<p v-if="loading" role="status">
			{{ t('proofing_gallery', 'Loading review rounds…') }}
		</p>
		<div v-else-if="loadFailed" class="review-panel__empty" role="alert">
			<strong>{{ t('proofing_gallery', 'Review rounds could not be loaded.') }}</strong>
			<NcButton variant="tertiary" @click="load">
				{{ t('proofing_gallery', 'Try again') }}
			</NcButton>
		</div>
		<div v-else-if="!enabledLinks.length" class="review-panel__empty">
			<span>{{ t('proofing_gallery', 'Off for all client links. Turn them on for a link to collect approvals and change requests.') }}</span>
			<NcButton v-if="canManageAccess" variant="tertiary" @click="emit('open-link-settings')">
				{{ t('proofing_gallery', 'Open client links') }}
			</NcButton>
		</div>
		<div v-else class="review-panel__list">
			<label class="review-panel__filter">
				<span>{{ t('proofing_gallery', 'Show review rounds') }}</span>
				<select v-model="filter">
					<option value="all">{{ t('proofing_gallery', 'All') }}</option>
					<option value="attention">{{ t('proofing_gallery', 'Needs attention') }}</option>
					<option value="approved">{{ t('proofing_gallery', 'Approved') }}</option>
					<option value="reviews">{{ t('proofing_gallery', 'Submitted for decision') }}</option>
					<option value="overdue">{{ t('proofing_gallery', 'Overdue') }}</option>
				</select>
			</label>
			<p v-if="!visibleLinks.length" role="status">
				{{ t('proofing_gallery', 'No review rounds match this filter.') }}
			</p>
			<article v-for="link in visibleLinks"
				:key="link.linkId"
				:data-review-link-id="link.linkId"
				:aria-label="link.name"
				tabindex="-1"
				:data-state="link.current?.status"
				:data-overdue="overdue(link) ? 'true' : undefined">
				<header class="review-round__head">
					<h3>{{ link.name }}</h3>
					<span class="review-round__chip" :data-tone="statusTone(link)">{{ roundStatus(link) }}</span>
					<span class="review-round__meta">
						{{ t('proofing_gallery', 'Round {round}', { round: link.current?.round ?? 1 }) }}<template v-if="link.current?.submittedLate"> · {{ t('proofing_gallery', 'Submitted late') }}</template><template v-else-if="link.dueDate"> · {{ overdue(link) ? t('proofing_gallery', 'Was due {date}', { date: formatDate(link.dueDate) }) : t('proofing_gallery', 'Due {date}', { date: formatDate(link.dueDate) }) }}</template>
					</span>
				</header>
				<p v-if="missingSubmission(link)" class="review-round__detail">
					{{ t('proofing_gallery', 'The submitted photos could not be identified. Ask the client to submit again using a new review link.') }}
				</p>
				<p v-else-if="link.current?.submittedBy" class="review-round__detail">
					{{ t('proofing_gallery', 'Submitted by {name}', { name: link.current.submittedBy }) }} · {{ n('proofing_gallery', '%n photo', '%n photos', link.progress?.count ?? 0) }}
					<span v-if="link.current.submittedAt"> · {{ formatDate(link.current.submittedAt) }}</span>
				</p>
				<p v-else-if="overdue(link)" class="review-round__detail">
					{{ t('proofing_gallery', 'Still waiting for the client.') }}
				</p>
				<ul v-if="link.progress?.fileIds?.length" class="review-round__photos" :aria-label="t('proofing_gallery', 'Photos in this round')">
					<li v-for="(fileId, position) in link.progress.fileIds" :key="fileId">
						<!-- Before approving, every photo of the round opens large. -->
						<button type="button"
							:aria-label="t('proofing_gallery', 'Open photo {number}', { number: position + 1 })"
							@click="openRound(link.progress.fileIds, position)">
							<img :src="ownerPreviewUrl(galleryId, fileId, 160, 160)" alt="" loading="lazy">
						</button>
					</li>
					<li v-if="(link.progress.count ?? 0) > link.progress.fileIds.length" class="review-round__photos-more">
						+{{ link.progress.count - link.progress.fileIds.length }}
					</li>
				</ul>
				<div class="review-panel__actions">
					<template v-if="editable(link) && !missingSubmission(link) && link.current?.status === 'submitted'">
						<NcButton variant="primary" :disabled="busyLink === link.linkId" @click="transition(link, 'approve')">
							{{ t('proofing_gallery', 'Approve') }}
						</NcButton>
						<NcButton variant="secondary" :disabled="busyLink === link.linkId" @click="transition(link, 'request-changes')">
							{{ t('proofing_gallery', 'Request changes') }}
						</NcButton>
					</template>
					<GalleryActionsMenu v-if="hasMoreActions(link)" :label="t('proofing_gallery', 'More actions for {name}', { name: link.name })">
						<button v-if="editable(link) && !missingSubmission(link) && link.current?.status === 'approved'"
							role="menuitem"
							type="button"
							:disabled="busyLink === link.linkId"
							@click="transition(link, 'reopen')">
							{{ t('proofing_gallery', 'Reopen') }}
						</button>
						<button v-if="canManageAccess && link.linkStatus !== 'revoked'"
							role="menuitem"
							type="button"
							@click="emit('open-link-settings', link.linkId)">
							{{ t('proofing_gallery', 'Open link settings') }}
						</button>
						<a v-if="linked(link.linkId, 'calendar')?.remote.url"
							role="menuitem"
							:href="linked(link.linkId, 'calendar')?.remote.url"
							target="_blank">{{ t('proofing_gallery', 'Open Calendar') }}</a>
						<button v-else-if="editable(link) && integrations?.calendar.available && link.dueDate && selectedCalendar"
							role="menuitem"
							type="button"
							@click="addCalendar(link)">
							{{ t('proofing_gallery', 'Add to Calendar') }}
						</button>
						<a v-if="linked(link.linkId, 'deck')?.remote.url"
							role="menuitem"
							:href="linked(link.linkId, 'deck')?.remote.url"
							target="_blank">{{ t('proofing_gallery', 'Open Deck card') }}</a>
						<button v-else-if="editable(link) && integrations?.deck.available && selectedBoard && selectedStack"
							role="menuitem"
							type="button"
							@click="addDeck(link)">
							{{ t('proofing_gallery', 'Create Deck card') }}
						</button>
						<a v-if="linked(link.linkId, 'talk')?.remote.url"
							role="menuitem"
							:href="linked(link.linkId, 'talk')?.remote.url"
							target="_blank">{{ t('proofing_gallery', 'Open Talk room') }}</a>
						<button v-if="editable(link) && integrations?.talk.available"
							role="menuitem"
							type="button"
							:data-tone="linked(link.linkId, 'talk') ? 'danger' : undefined"
							@click="toggleTalk(link)">
							{{ linked(link.linkId, 'talk') ? t('proofing_gallery', 'Remove Talk room') : t('proofing_gallery', 'Create private Talk room') }}
						</button>
					</GalleryActionsMenu>
				</div>
				<details v-if="link.history.length > 1" class="studio-disclosure studio-disclosure--inline">
					<summary>{{ t('proofing_gallery', 'Round history') }}</summary><ol>
						<li v-for="round in link.history" :key="round.round">
							<span>{{ t('proofing_gallery', 'Round {round}', { round: round.round }) }}</span><strong>{{ labels[round.status] }}</strong><time>{{ formatDate(round.updatedAt) }}</time>
						</li>
					</ol>
				</details>
			</article>
		</div>
		<OwnerPhotoViewer v-model:index="viewerIndex" :gallery-id="galleryId" :photos="viewerPhotos" />
	</section>
</template>

<style scoped src="../styles/ReviewWorkflowPanel.css"></style>
