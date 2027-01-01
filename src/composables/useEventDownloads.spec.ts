import { nextTick, ref } from 'vue'
import { expect, it, vi } from 'vitest'

import { applyEventDownloadPolicy } from '../services/eventApi.ts'
import { useEventDownloads } from './useEventDownloads.ts'

vi.mock('../services/eventApi.ts', () => ({ applyEventDownloadPolicy: vi.fn() }))
vi.mock('../services/confirmAction.ts', () => ({ confirmAction: async () => true }))
vi.mock('@nextcloud/dialogs', () => ({ showError: vi.fn() }))
vi.mock('../l10n.ts', () => ({ t: (_app: string, key: string) => key }))

it('preserves other results on retry and discards stale failures when the scope changes', async () => {
	const scope = ref<'selection' | 'none'>('selection')
	const save = vi.fn(async () => true)
	const { apply, result } = useEventDownloads({
		busy: ref(false),
		scope: () => scope.value,
		galleryId: () => 10,
		save,
		refresh: async () => {},
	})
	const api = vi.mocked(applyEventDownloadPolicy)
	api.mockResolvedValueOnce({
		updated: 1,
		failed: 2,
		skipped: 1,
		results: [
			{ linkId: 1, name: 'A', error: null },
			{ linkId: 2, name: 'B', error: 'share_missing' },
			{ linkId: 3, name: 'C', error: 'restore_failed' },
		],
	}).mockResolvedValueOnce({
		updated: 1,
		failed: 0,
		skipped: 0,
		results: [{ linkId: 2, name: 'B', error: null }],
	})
	await apply()
	await apply(1)
	await apply(2)
	expect(api).toHaveBeenLastCalledWith(10, 'selection', [2])
	expect(save).toHaveBeenCalledTimes(1)
	expect(result.value).toMatchObject({ updated: 2, failed: 1, skipped: 1 })
	expect(result.value?.results.map(item => item.error)).toEqual([null, null, 'restore_failed'])
	scope.value = 'none'
	await nextTick()
	expect(result.value).toBeNull()
	await apply(3)
	expect(api).toHaveBeenCalledTimes(2)
})
