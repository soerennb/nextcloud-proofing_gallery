import { describe, expect, it, vi } from 'vitest'
import { galleryPhaseHint } from './galleryPhaseHint.ts'
vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string) => text }))

describe('gallery phase hints', () => {
	it('promises client results only where clients can send them', () => {
		expect(galleryPhaseHint('shared')).toContain('New client results')
		expect(galleryPhaseHint('shared', { collectsResults: false })).toBe('The gallery is shared with your client.')
		expect(galleryPhaseHint('shared', { event: true, collectsResults: true })).toContain('personal links from Event delivery')
		expect(galleryPhaseHint('draft', { publishReady: true })).toContain('download permissions')
		expect(galleryPhaseHint('draft', { publishReady: true, event: true })).toContain('personal links')
		expect(galleryPhaseHint('draft', { event: true })).toContain('Add photos')
	})
})
