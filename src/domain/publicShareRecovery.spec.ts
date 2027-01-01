import { describe, expect, it, vi } from 'vitest'

vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, message: string) => message }))

import { missingPublicShare, publicShareError, rejectedPassword } from './publicShareRecovery.ts'

describe('public share recovery', () => {
	it('offers recovery only for the explicit missing-share conflict', () => {
		expect(missingPublicShare({ response: { status: 409, data: { code: 'public_share_missing' } } })).toBe(true)
		for (const error of [null, new Error('offline'), { response: { status: 404 } }, { response: { status: 409, data: { code: 'revision_conflict' } } }]) {
			expect(missingPublicShare(error)).toBe(false)
		}
	})
	it('names the blocking readiness check instead of the generic not-ready message', () => {
		const notReady = (code: string) => ({ response: { status: 422, data: { code: 'gallery_not_ready', message: 'The gallery is not ready to publish', checks: [{ code: 'publishing_allowed', state: 'ready' }, { code, state: 'blocked' }] } } })
		expect(publicShareError(notReady('source_readable'), 'fallback')).toBe('The photo source is unavailable. Choose another folder, then set up the link again.')
		expect(publicShareError(notReady('media_available'), 'fallback')).toBe('Add at least one photo or video before publishing.')
		expect(publicShareError(notReady('unknown_check'), 'fallback')).toBe('The gallery is not ready to publish')
		expect(publicShareError({ response: { status: 422, data: {} } }, 'fallback')).toBe('fallback')
	})
	it('recognises a password the server policy turned down', () => {
		expect(rejectedPassword({ response: { status: 422, data: { code: 'password_rejected', message: 'Too short' } } })).toBe(true)
		for (const error of [null, new Error('offline'), { response: { status: 422, data: { message: 'Expiry too late' } } }]) expect(rejectedPassword(error)).toBe(false)
	})
})
