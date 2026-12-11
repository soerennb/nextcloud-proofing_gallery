import { describe, expect, it } from 'vitest'

import { n, t } from './l10n.ts'

describe('app translation', () => {
	it('keeps titles with HTML characters intact, because Vue escapes the rendered text', () => {
		expect(t('proofing_gallery', 'Actions for {title}', { title: 'Anna & Ben <3' })).toBe('Actions for Anna & Ben <3')
		expect(n('proofing_gallery', '{count} entry', '{count} entries', 2, { count: 'Müller & Söhne' })).toBe('Müller & Söhne entries')
	})
})
