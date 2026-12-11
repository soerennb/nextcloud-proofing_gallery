import { describe, expect, it, vi } from 'vitest'
import { publicEmptyState } from './publicEmptyState.ts'
vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string, vars?: Record<string, string>) => text.replace('{date}', vars?.date ?? ''), getCanonicalLocale: () => 'en-US' }))

describe('public empty state', () => {
	it('tells event guests whether their personal links are scheduled or already sent', () => {
		expect(publicEmptyState({ event: true, eventDelivery: { state: 'waiting', releaseAt: null } }).title).toBe('Your photos come with a personal link')
		expect(publicEmptyState({ event: true, eventDelivery: { state: 'scheduled', releaseAt: 1797152400 } })).toMatchObject({ title: 'Your photos are on their way', text: expect.stringContaining('2026') })
		expect(publicEmptyState({ event: true, eventDelivery: { state: 'released', releaseAt: null } }).title).toBe('Your personal link has been sent')
	})

	it('promises live arrivals for photo booths', () => {
		expect(publicEmptyState({ event: false, live: true }).title).toBe('Waiting for the first photos')
		expect(publicEmptyState({ event: false }).title).toBe('This gallery is empty')
	})
	it('names a folder instead of the whole gallery', () => {
		expect(publicEmptyState({ event: false, folder: true }).title).toBe('No photos in this folder')
	})
})
