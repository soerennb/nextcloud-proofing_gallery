import { t } from '../l10n.ts'

import { formatDate, isOverdue } from './dateFormat.ts'
import type { PublicReviewState, ReviewRound } from '../publicTypes.ts'

export function reviewIsOpen(round: ReviewRound | null): boolean {
	return round?.status === 'awaiting_feedback' || round?.status === 'changes_requested'
}

export type PublicGalleryStatusTone = 'delivery' | 'complete' | 'due' | 'overdue' | 'sent' | 'changes' | 'approved'

export interface PublicGalleryStatus {
	tone: PublicGalleryStatusTone
	title: string
	text: string
}

/**
 * The one status line a guest sees above the photos and in the selection bar:
 * delivery first, then the review round, then the guest's own sent selection.
 *
 * @param state What the page knows about the gallery and this guest.
 * @param state.delivered The photographer finished the gallery.
 * @param state.canDownload Guests may download photos.
 * @param state.review The link's review round.
 * @param state.sentAt When this guest last sent a selection (Unix seconds), if at all.
 */
export function publicGalleryStatus(state: { delivered: boolean; canDownload: boolean; review: PublicReviewState; sentAt: number | null }): PublicGalleryStatus | null {
	if (state.delivered) return deliveredStatus(state.canDownload)
	if (!state.review.enabled) return sentStatus(state.sentAt, false)
	const { current: round, dueDate: due } = state.review
	switch (round?.status) {
		case 'submitted':
			return round.mine === false ? otherSentStatus(round.submittedAt) : sentStatus(round.submittedAt, round.submittedLate)
		case 'approved':
			return { tone: 'approved', title: t('proofing_gallery', 'Your selection is approved'), text: t('proofing_gallery', 'Your photographer is now finishing your photos.') }
		case 'changes_requested':
			return { tone: 'changes', title: t('proofing_gallery', 'Your photographer asked for changes'), text: due && !isOverdue(due) ? t('proofing_gallery', 'Please update your selection by {date}', { date: formatDate(due) }) : t('proofing_gallery', 'Please update your selection.') }
		case 'awaiting_feedback':
			if (!due) return null
			return isOverdue(due)
				? { tone: 'overdue', title: t('proofing_gallery', 'Your selection was due {date}', { date: formatDate(due) }), text: t('proofing_gallery', 'You can still choose and send your photos.') }
				: { tone: 'due', title: t('proofing_gallery', 'Please choose by {date}', { date: formatDate(due) }), text: '' }
		default:
			return null
	}
}

// Someone else on this link, or a visitor the page does not know yet, must not read that they sent something.
function otherSentStatus(submittedAt: number | null): PublicGalleryStatus | null {
	if (submittedAt === null) return null
	return {
		tone: 'sent',
		title: t('proofing_gallery', 'A selection was sent on {date}', { date: formatDate(submittedAt) }),
		text: t('proofing_gallery', 'The photographer is now looking at it.'),
	}
}

function sentStatus(submittedAt: number | null, late: boolean): PublicGalleryStatus | null {
	if (submittedAt === null) return null
	const date = formatDate(submittedAt)
	return {
		tone: 'sent',
		title: late ? t('proofing_gallery', 'Submitted late on {date}', { date }) : t('proofing_gallery', 'Sent on {date}, thank you', { date }),
		text: t('proofing_gallery', 'Your photographer will get back to you.'),
	}
}

// A completed gallery offers its downloads; without them it only stops inviting guests to choose.
function deliveredStatus(canDownload: boolean): PublicGalleryStatus {
	return canDownload
		? { tone: 'delivery', title: t('proofing_gallery', 'Your photos are ready'), text: t('proofing_gallery', 'Download them in full quality whenever you like.') }
		: { tone: 'complete', title: t('proofing_gallery', 'This gallery is complete'), text: t('proofing_gallery', 'Your photographer has finished it. You can still look through your photos.') }
}
