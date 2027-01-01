import { describe, expect, it, vi } from 'vitest'
import { publicGalleryStatus } from './publicGalleryStatus.ts'
import type { PublicReviewState } from '../publicTypes.ts'
vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string, vars?: Record<string, string>) => text.replace('{date}', vars?.date ?? ''), getCanonicalLocale: () => 'en-US' }))

function review(status: 'awaiting_feedback' | 'submitted' | 'changes_requested' | 'approved' | null, dueDate: string | null = null): PublicReviewState {
	return {
		enabled: status !== null,
		dueDate,
		rules: { minimum: 0, maximum: 0 },
		progress: null,
		current: status === null ? null : { round: 1, status, dueDate, submittedLate: false, submittedAt: status === 'submitted' ? 1797152400 : null, decidedAt: null, updatedAt: 0 },
	}
}

describe('public gallery status', () => {
	it('puts a finished delivery first when guests may download', () => {
		expect(publicGalleryStatus({ delivered: true, canDownload: true, review: review('submitted'), sentAt: null })?.tone).toBe('delivery')
	})

	it('names the deadline of an open round and admits when it has passed', () => {
		expect(publicGalleryStatus({ delivered: false, canDownload: false, review: review('awaiting_feedback', '2999-12-15'), sentAt: null })).toMatchObject({ tone: 'due', title: expect.stringContaining('2999') })
		expect(publicGalleryStatus({ delivered: false, canDownload: false, review: review('awaiting_feedback', '2000-01-10'), sentAt: null })?.tone).toBe('overdue')
	})

	it('thanks the guest with the date of a submitted round or sent selection', () => {
		expect(publicGalleryStatus({ delivered: false, canDownload: false, review: review('submitted', '2000-01-10'), sentAt: null })).toMatchObject({ tone: 'sent', title: expect.stringContaining('2026') })
		expect(publicGalleryStatus({ delivered: false, canDownload: false, review: review(null), sentAt: 1797152400 })?.tone).toBe('sent')
		expect(publicGalleryStatus({ delivered: false, canDownload: false, review: review(null), sentAt: null })).toBeNull()
	})

	it('does not thank a visitor for a selection somebody else sent', () => {
		const round = review('submitted')
		round.current!.mine = false
		const status = publicGalleryStatus({ delivered: false, canDownload: false, review: round, sentAt: null })
		expect(status?.title).not.toContain('thank you')
		expect(status?.tone).toBe('sent')
	})

	it('never treats a saved draft as a submitted review', () => {
		const state = { delivered: false, canDownload: false, sentAt: 1797152400 }
		expect(publicGalleryStatus({ ...state, review: review('awaiting_feedback') })).toBeNull()
		expect(publicGalleryStatus({ ...state, review: review('awaiting_feedback', '2000-01-01') })?.tone).toBe('overdue')
	})

	it('retains the recorded late submission even when the deadline has changed', () => {
		const round = review('submitted', '2999-01-01')
		round.current!.submittedLate = true
		expect(publicGalleryStatus({ delivered: false, canDownload: false, review: round, sentAt: null })?.title).toContain('late')
	})

	it('reports the photographer\'s decision on the round', () => {
		expect(publicGalleryStatus({ delivered: false, canDownload: false, review: review('changes_requested', '2999-01-01'), sentAt: null })?.tone).toBe('changes')
		expect(publicGalleryStatus({ delivered: false, canDownload: false, review: review('approved'), sentAt: null })?.tone).toBe('approved')
	})

	it('ends the invitation to choose once the photographer completed the gallery without downloads', () => {
		const status = publicGalleryStatus({ delivered: true, canDownload: false, review: review(null), sentAt: 123 })
		expect(status?.tone).toBe('complete')
	})
})
