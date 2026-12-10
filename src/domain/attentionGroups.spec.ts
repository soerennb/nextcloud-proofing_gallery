import { describe, expect, it } from 'vitest'

import type { GalleryAttention } from '../types.ts'
import { attentionGroups } from './attentionGroups.ts'

const quiet: GalleryAttention = { openSelections: 0, uploadsAwaitingReview: 0, submittedReviews: 0, overdueReviews: 0, recentComments: 0, expiringLinks: 0, nextLinkExpiryAt: null, lastClientActivityAt: null, needsAttention: true }

describe('attentionGroups', () => {
	it('lists each gallery once under its most pressing task, in task order', () => {
		const groups = attentionGroups([
			{ id: 1, attention: { ...quiet, openSelections: 2, recentComments: 1 } },
			{ id: 2, attention: { ...quiet, submittedReviews: 1, overdueReviews: 1 } },
			{ id: 3, attention: { ...quiet, expiringLinks: 1 } },
			{ id: 4, attention: null },
		])
		expect(groups.map(group => [group.task, group.items.map(item => item.id)])).toEqual([
			['decisions', [2]],
			['selections', [1]],
			['links', [3]],
			['other', [4]],
		])
	})
})
