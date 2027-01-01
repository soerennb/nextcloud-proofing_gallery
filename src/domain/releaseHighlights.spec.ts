import { describe, expect, it, vi } from 'vitest'
import { compareReleaseLines, decideReleaseHighlights, releaseHighlights, releaseLine } from './releaseHighlights.ts'
import type { ReleaseHighlights } from './releaseHighlights.ts'
vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string) => text }))

const catalogue: ReleaseHighlights[] = [
	{ version: '1.0', highlights: () => [] },
	{ version: '0.14', highlights: () => [] },
]
const on = (seenVersion: string | null) => ({ enabled: true, seenVersion })

describe('release highlights', () => {
	it('reduces app versions to their release line', () => {
		expect(releaseLine('0.14.2')).toBe('0.14')
		expect(releaseLine('1.0')).toBe('1.0')
		expect(releaseLine('1.0.0-beta.1')).toBeNull()
		expect(releaseLine(undefined)).toBeNull()
		expect(compareReleaseLines('0.9', '0.14')).toBeLessThan(0)
		expect(compareReleaseLines('1.0', '0.14')).toBeGreaterThan(0)
	})

	it('shows the newest highlights once after an update', () => {
		expect(decideReleaseHighlights(on('0.13'), '0.14.0', true, catalogue)).toMatchObject({ action: 'show', version: '0.14', release: { version: '0.14' } })
		expect(decideReleaseHighlights(on('0.13'), '1.0.1', true, catalogue)).toMatchObject({ action: 'show', version: '1.0', release: { version: '1.0' } })
		expect(decideReleaseHighlights(on('0.14'), '0.14.3', true, catalogue)).toEqual({ action: 'none' })
		expect(decideReleaseHighlights(on('1.0'), '0.14.0', true, catalogue)).toEqual({ action: 'none' })
	})

	it('shows existing photographers the current highlights when nothing was recorded yet', () => {
		expect(decideReleaseHighlights(on(null), '0.14.0', true, catalogue)).toMatchObject({ action: 'show', version: '0.14' })
	})

	it('lets new users start from the current release without a dialog', () => {
		expect(decideReleaseHighlights(on(null), '0.14.0', false, catalogue)).toEqual({ action: 'record', version: '0.14' })
	})

	it('records silently when highlights are switched off or the release has none', () => {
		expect(decideReleaseHighlights({ enabled: false, seenVersion: '0.13' }, '0.14.0', true, catalogue)).toEqual({ action: 'record', version: '0.14' })
		expect(decideReleaseHighlights(on('0.14'), '0.15.0', true, catalogue)).toEqual({ action: 'record', version: '0.15' })
	})

	it('ignores versions it cannot read', () => {
		expect(decideReleaseHighlights(on('0.13'), '', true, catalogue)).toEqual({ action: 'none' })
	})

	it('keeps the 1.0 highlights for the upgrade to 1.0', () => {
		expect(decideReleaseHighlights(on('0.14'), '0.15.0', true)).toEqual({ action: 'record', version: '0.15' })
		expect(decideReleaseHighlights(on('0.15'), '0.16.3', true)).toMatchObject({ action: 'show', release: { version: '0.16' } })
		expect(decideReleaseHighlights(on('0.16'), '1.0.0', true)).toMatchObject({ action: 'show', release: { version: '1.0' } })
	})

	it('ships three to five highlights per release', () => {
		for (const release of releaseHighlights) {
			expect(releaseLine(release.version)).toBe(release.version)
			expect(release.highlights().length).toBeGreaterThanOrEqual(3)
			expect(release.highlights().length).toBeLessThanOrEqual(5)
		}
	})
})
