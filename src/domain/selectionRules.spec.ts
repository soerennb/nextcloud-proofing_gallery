import { describe, expect, it } from 'vitest'

import { selectionProgress, selectionRangeLabel } from './selectionRules.ts'

describe('selection rules', () => {
	it('describes each kind of limit in customer wording', () => {
		expect(selectionRangeLabel({ minimum: 0, maximum: 0 })).toBe('')
		expect(selectionRangeLabel({ minimum: 10, maximum: 20 })).toBe('Choose 10–20 photos')
		expect(selectionRangeLabel({ minimum: 5, maximum: 5 })).toBe('Choose 5 photos')
		expect(selectionRangeLabel({ minimum: 3, maximum: 0 })).toBe('Choose at least 3 photos')
		expect(selectionRangeLabel({ minimum: 0, maximum: 1 })).toBe('Choose up to 1 photo')
	})

	it('reports whether the count is below, within or above the limits', () => {
		expect(selectionProgress(2, { minimum: 3, maximum: 5 })).toBe('low')
		expect(selectionProgress(4, { minimum: 3, maximum: 5 })).toBe('ok')
		expect(selectionProgress(6, { minimum: 3, maximum: 5 })).toBe('high')
		expect(selectionProgress(0, { minimum: 0, maximum: 0 })).toBe('ok')
	})
})
