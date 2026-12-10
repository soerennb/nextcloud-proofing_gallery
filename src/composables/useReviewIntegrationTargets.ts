import axios from '@nextcloud/axios'
import { generateUrl } from '@nextcloud/router'
import { computed, ref, watch } from 'vue'

import { fetchReviewIntegrations } from '../services/galleryApi.ts'
import type { ReviewIntegrationStatus } from '../services/galleryApi.ts'

export interface DeckBoard { id: number; title: string; stacks?: Array<{ id: number; title: string }> }
interface StoredTargets { calendar?: string; board?: number | null; stack?: number | null }

const STORAGE_KEY = 'proofing_gallery:review-integration-targets'

function readStored(): StoredTargets {
	try { return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}') as StoredTargets } catch { return {} }
}

function writeStored(targets: StoredTargets) {
	try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(targets)) } catch { /* Private mode keeps the defaults. */ }
}

/**
 * Where review follow-ups go: the Calendar for deadlines and the Deck stack for
 * cards. The choice is made once in Settings → Integrations and remembered in
 * this browser, so review rounds show only the actions themselves.
 *
 * @param galleryId Returns the gallery whose integration links are loaded.
 */
export function useReviewIntegrationTargets(galleryId: () => number) {
	const integrations = ref<ReviewIntegrationStatus | null>(null)
	const deckBoards = ref<DeckBoard[]>([])
	const stored = readStored()
	const calendar = ref(stored.calendar ?? '')
	const board = ref<number | null>(stored.board ?? null)
	const stack = ref<number | null>(stored.stack ?? null)
	const stacks = computed(() => deckBoards.value.find(item => item.id === board.value)?.stacks ?? [])

	function ensureValid() {
		const calendars = integrations.value?.calendar.items ?? []
		if (!calendars.some(item => item.uri === calendar.value)) calendar.value = calendars[0]?.uri ?? ''
		if (!deckBoards.value.some(item => item.id === board.value)) board.value = deckBoards.value[0]?.id ?? null
		if (!stacks.value.some(item => item.id === stack.value)) stack.value = stacks.value[0]?.id ?? null
	}

	async function loadDeck() {
		try {
			const { data } = await axios.get<DeckBoard[]>(generateUrl('/apps/deck/api/v1.0/boards'), { params: { details: true }, headers: { 'OCS-APIRequest': 'true' } })
			deckBoards.value = data.filter(item => item.stacks?.length)
		} catch {
			if (integrations.value) integrations.value.deck.available = false
		}
	}

	async function load() {
		try {
			integrations.value = await fetchReviewIntegrations(galleryId())
			if (integrations.value.deck.available && !deckBoards.value.length) await loadDeck()
		} catch {
			integrations.value = { calendar: { available: false, items: [] }, deck: { available: false }, talk: { available: false }, links: [] }
		}
		ensureValid()
	}

	watch(board, () => { if (!stacks.value.some(item => item.id === stack.value)) stack.value = stacks.value[0]?.id ?? null })
	watch([calendar, board, stack], () => writeStored({ calendar: calendar.value, board: board.value, stack: stack.value }))

	return { integrations, deckBoards, calendar, board, stack, stacks, load }
}
