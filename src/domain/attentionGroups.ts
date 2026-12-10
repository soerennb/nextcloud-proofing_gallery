import { t } from '@nextcloud/l10n'

import type { GalleryAttention } from '../types.ts'

export type AttentionTask = 'source' | 'decisions' | 'overdue' | 'selections' | 'uploads' | 'comments' | 'links' | 'other'

export interface AttentionGroup<T> { task: AttentionTask; label: string; items: T[] }

// The most pressing task decides where a gallery appears, so each gallery is listed once.
const order: Array<[AttentionTask, (attention: GalleryAttention) => boolean]> = [
	['source', attention => attention.sourceUnavailable === true],
	['decisions', attention => attention.submittedReviews > 0],
	['overdue', attention => attention.overdueReviews > 0],
	['selections', attention => attention.openSelections > 0],
	['uploads', attention => attention.uploadsAwaitingReview > 0],
	['comments', attention => attention.recentComments > 0],
	['links', attention => attention.expiringLinks > 0],
]

/**
 * The attention inbox, grouped by what the photographer has to do next.
 *
 * @param items Galleries that need attention, in their list order.
 */
export function attentionGroups<T extends { attention?: GalleryAttention | null }>(items: T[]): AttentionGroup<T>[] {
	const labels: Record<AttentionTask, string> = {
		source: t('proofing_gallery', 'Photo source missing'),
		decisions: t('proofing_gallery', 'Decisions waiting for you'),
		overdue: t('proofing_gallery', 'Overdue reviews'),
		selections: t('proofing_gallery', 'Selections to finish'),
		uploads: t('proofing_gallery', 'Guest uploads to check'),
		comments: t('proofing_gallery', 'New comments'),
		links: t('proofing_gallery', 'Links expiring soon'),
		other: t('proofing_gallery', 'Other'),
	}
	const groups = new Map<AttentionTask, T[]>()
	for (const item of items) {
		const task = item.attention ? order.find(([, matches]) => matches(item.attention!))?.[0] ?? 'other' : 'other'
		groups.set(task, [...(groups.get(task) ?? []), item])
	}
	return [...order.map(([task]) => task), 'other' as const]
		.filter(task => groups.has(task))
		.map(task => ({ task, label: labels[task], items: groups.get(task)! }))
}
