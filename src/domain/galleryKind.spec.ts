import { describe, expect, it } from 'vitest'

import { galleryKind, galleryKindLabels } from './galleryKind.ts'

describe('gallery kind', () => {
	it('lets photo booths and event deliveries stand apart from their stored purpose', () => {
		expect(galleryKind({ purpose: 'delivery', deliveryMode: 'standard', photoBooth: true })).toBe('photobooth')
		expect(galleryKind({ purpose: 'selection', deliveryMode: 'event' })).toBe('event')
		expect(galleryKind({ purpose: 'showcase', deliveryMode: 'standard' })).toBe('showcase')
	})

	it('names presentations the same way as the project wizard', () => {
		expect(galleryKindLabels.showcase).toBe('Present photos')
	})
})

describe('purpose lists', () => {
	it('offers the same starting purposes in the wizard and in both default settings, never Custom setup', async () => {
		const { creatablePurposes } = await import('./projectCreation.ts')
		expect(creatablePurposes).toEqual(['delivery', 'showcase', 'selection', 'proofing', 'uploads'])
		// The list filter adds the kinds a gallery can turn into: event deliveries, photo booths and custom setups.
		expect(Object.keys(galleryKindLabels)).toEqual([...creatablePurposes, 'event', 'photobooth', 'custom'])
	})
})
