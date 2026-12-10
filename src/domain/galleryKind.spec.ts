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
