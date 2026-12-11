<script setup lang="ts">
import { showError, showSuccess } from '@nextcloud/dialogs'
import { t } from '@nextcloud/l10n'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import { nextTick, onMounted, ref } from 'vue'
import ArrowRightIcon from 'vue-material-design-icons/ArrowRight.vue'
import CheckIcon from 'vue-material-design-icons/Check.vue'
import CloseIcon from 'vue-material-design-icons/Close.vue'
import StarIcon from 'vue-material-design-icons/Star.vue'

import { confirmGuestSignalApply } from '../services/cullingDialogs.ts'
import { fetchGuestRatings, previewGuestRatingPromotion, promoteGuestRatings } from '../services/galleryApi.ts'
import type { GuestRatingAggregate, GuestRatingPromotion, IndexedMediaItem, MediaCull } from '../types.ts'

/** Private client ratings and their reviewed promotion into owner culling. */
const props = defineProps<{ galleryId: number; items: IndexedMediaItem[]; selectedIds: number[] }>()
const emit = defineEmits<{ 'toggle-select': [fileId: number]; applied: [states: MediaCull[]] }>()

const guestWorking = ref(false)
const guestRatings = ref<GuestRatingAggregate[]>([])
const guestRatingsTotal = ref(0)
const guestRatingsCursor = ref<string | null>(null)
const guestPlan = ref<GuestRatingPromotion[]>([])

async function loadGuestSignals() {
	guestWorking.value = true
	try {
		const page = await fetchGuestRatings(props.galleryId)
		guestRatings.value = page.items
		guestRatingsTotal.value = page.total
		guestRatingsCursor.value = page.nextCursor
		guestPlan.value = []
		await nextTick()
		document.getElementById('guest-signal-title')?.closest('section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
	} catch { showError(t('proofing_gallery', 'Client ratings could not be loaded.')) } finally { guestWorking.value = false }
}

async function loadMoreGuestSignals() {
	if (!guestRatingsCursor.value || guestWorking.value) return
	guestWorking.value = true
	try {
		const page = await fetchGuestRatings(props.galleryId, guestRatingsCursor.value)
		guestRatings.value.push(...page.items)
		guestRatingsTotal.value = page.total
		guestRatingsCursor.value = page.nextCursor
	} catch { showError(t('proofing_gallery', 'Client ratings could not be loaded.')) } finally { guestWorking.value = false }
}

async function buildGuestPlan() {
	const ids = props.selectedIds.length ? props.selectedIds : guestRatings.value.map(item => item.fileId)
	if (!ids.length || guestWorking.value) return
	guestWorking.value = true
	try {
		guestPlan.value = await previewGuestRatingPromotion(props.galleryId, ids.slice(0, 200))
	} catch {
		showError(t('proofing_gallery', 'The promotion preview could not be created.'))
	} finally { guestWorking.value = false }
}

async function applyGuestPlan() {
	if (!guestPlan.value.length || guestWorking.value) return
	if (!await confirmGuestSignalApply()) return
	guestWorking.value = true
	try {
		const updated = await promoteGuestRatings(props.galleryId, guestPlan.value)
		emit('applied', updated)
		guestPlan.value = []
		showSuccess(t('proofing_gallery', 'Client signal applied to owner culling. XMP remains unchanged.'))
	} catch {
		showError(t('proofing_gallery', 'Client feedback or owner culling changed. Create a fresh preview.'))
	} finally { guestWorking.value = false }
}

onMounted(loadGuestSignals)
</script>

<template>
	<section class="guest-signal" aria-labelledby="guest-signal-title">
		<header>
			<div>
				<h3 id="guest-signal-title">
					{{ t('proofing_gallery', 'Client signal') }}
				</h3><p>{{ t('proofing_gallery', 'Private feedback from your clients; guests never see each other’s ratings.') }}</p>
			</div>
			<NcButton variant="tertiary" :disabled="guestWorking" @click="loadGuestSignals">
				{{ t('proofing_gallery', 'Refresh') }}
			</NcButton>
		</header>
		<div v-if="guestWorking && !guestRatings.length" class="xmp-sync__loading">
			<NcLoadingIcon :size="24" /> {{ t('proofing_gallery', 'Loading private ratings…') }}
		</div>
		<div v-else-if="!guestRatings.length" class="guest-signal__empty">
			{{ t('proofing_gallery', 'No client ratings have been submitted yet.') }}
		</div>
		<template v-else>
			<div class="guest-signal__summary">
				<strong>{{ guestRatingsTotal }}</strong><span>{{ t('proofing_gallery', 'rated photographs') }}</span><strong>{{ guestRatings.reduce((sum, item) => sum + item.count, 0) }}</strong><span>{{ t('proofing_gallery', 'private ratings on this page') }}</span>
			</div>
			<ul class="guest-signal__items">
				<li v-for="aggregate in guestRatings" :key="aggregate.fileId" :class="{ selected: selectedIds.includes(aggregate.fileId) }">
					<button type="button" :aria-pressed="selectedIds.includes(aggregate.fileId)" @click="emit('toggle-select', aggregate.fileId)">
						<span><strong>{{ items.find(item => item.id === aggregate.fileId)?.name || `#${aggregate.fileId}` }}</strong><small>{{ aggregate.count }} · Ø {{ aggregate.average.toFixed(1) }} <StarIcon :size="11" class="inline-star" /> · {{ aggregate.picks.pick }} <CheckIcon :size="11" class="inline-pick" /> · {{ aggregate.picks.reject }} <CloseIcon :size="11" class="inline-reject" /></small></span><b>{{ Math.round(aggregate.average) }}<StarIcon :size="11" class="inline-star" /></b>
					</button>
					<details class="studio-disclosure studio-disclosure--inline">
						<summary>{{ t('proofing_gallery', 'Show individual ratings') }}</summary><span v-for="individual in aggregate.individuals" :key="`${individual.actorKind}:${individual.actorUid ?? individual.guestId ?? 'unknown'}`">{{ individual.name }} · {{ individual.rating }} <StarIcon :size="10" class="inline-star" /> · {{ individual.pick }}</span>
					</details>
				</li>
			</ul>
			<NcButton v-if="guestRatingsCursor"
				variant="tertiary"
				:disabled="guestWorking"
				@click="loadMoreGuestSignals">
				{{ t('proofing_gallery', 'Load more ratings') }}
			</NcButton>
			<div class="guest-signal__actions">
				<NcButton :disabled="guestWorking" @click="buildGuestPlan">
					{{ selectedIds.length ? t('proofing_gallery', 'Preview selected') : t('proofing_gallery', 'Preview all') }}
				</NcButton>
				<span>{{ t('proofing_gallery', 'A preview is required before owner culling changes.') }}</span>
			</div>
			<div v-if="guestPlan.length" class="guest-signal__plan">
				<h4>{{ t('proofing_gallery', 'Promotion preview') }}</h4>
				<div v-for="plan in guestPlan" :key="plan.fileId">
					<strong>{{ items.find(item => item.id === plan.fileId)?.name || `#${plan.fileId}` }}</strong><span>{{ plan.owner.rating }}<StarIcon :size="11" class="inline-star" /> / {{ plan.owner.pick }} <ArrowRightIcon :size="11" /> {{ plan.target.rating }}<StarIcon :size="11" class="inline-star" /> / {{ plan.target.pick }}</span>
				</div>
				<NcButton variant="primary" :disabled="guestWorking" @click="applyGuestPlan">
					{{ t('proofing_gallery', 'Apply to owner culling') }}
				</NcButton>
			</div>
			<p class="xmp-sync__notice">
				{{ t('proofing_gallery', 'This action updates owner culling only. XMP changes still require the separate XMP sync.') }}
			</p>
		</template>
	</section>
</template>
