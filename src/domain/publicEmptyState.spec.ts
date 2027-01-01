import { describe, expect, it, vi } from 'vitest'
import { publicEmptyState } from './publicEmptyState.ts'
vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string, vars?: Record<string, string>) => Object.entries(vars ?? {}).reduce((out, [key, value]) => out.replaceAll(`{${key}}`, value), text), getCanonicalLocale: () => 'en-US' }))

describe('public empty state', () => {
	it('tells event guests whether their personal links are scheduled or already sent', () => {
		expect(publicEmptyState({ event: true, eventDelivery: { state: 'waiting', releaseAt: null } }).title).toBe('Your photos come with a personal link')
		expect(publicEmptyState({ event: true, eventDelivery: { state: 'scheduled', releaseAt: 1797152400 } })).toMatchObject({ title: 'Your photos are on their way', text: expect.stringContaining('2026') })
		expect(publicEmptyState({ event: true, eventDelivery: { state: 'released', releaseAt: null } }).title).toBe('Your personal link has been sent')
		// The release time is the guest's own clock time, without an offset code, and names who sends the links.
		const scheduled = publicEmptyState({ event: true, eventDelivery: { state: 'scheduled', releaseAt: 1797152400 }, studio: 'Studio Nord' }).text
		expect(scheduled).toMatch(/^Studio Nord sends the personal links on .*2026/)
		expect(scheduled).not.toMatch(/GMT|UTC/)
	})

	it('dates the email, names the studio and never promises an email that was not sent', () => {
		const emailed = publicEmptyState({ event: true, studio: 'Studio Nord', eventDelivery: { state: 'released', releaseAt: null, sentAt: 1797152400, emailed: true } })
		expect(emailed.title).toMatch(/^Personal links were emailed on .*2026/)
		expect(emailed.text).toContain('Studio Nord')
		const direct = publicEmptyState({ event: true, studio: 'Studio Nord', eventDelivery: { state: 'released', releaseAt: null, sentAt: 1797152400, emailed: false } })
		expect(direct).toEqual({ title: 'Your photos come with a personal link', text: 'Studio Nord shares the personal links directly. Ask them for yours.' })
		expect(publicEmptyState({ event: true, eventDelivery: { state: 'released', releaseAt: null, emailed: false } }).text).toContain('Your photographer')
		// With the request form, guests are pointed to it instead of having to write to the studio.
		expect(publicEmptyState({ event: true, studio: 'Studio Nord', eventDelivery: { state: 'released', releaseAt: null, emailed: true, linkRequest: true } }).text).toContain('sent again here')
	})

	it('promises live arrivals for photo booths', () => {
		expect(publicEmptyState({ event: false, live: true }).title).toBe('Waiting for the first photos')
		expect(publicEmptyState({ event: false }).title).toBe('This gallery is empty')
	})
	it('answers a search without results instead of calling the gallery empty', () => {
		expect(publicEmptyState({ event: false, search: ' zzz ' })).toEqual({ title: 'No photos match “zzz”', text: 'The search looks at file names only. Try part of a file name, or clear the search to see all photos again.' })
		expect(publicEmptyState({ event: false, folder: true, search: 'beach' }).title).toBe('No photos match “beach”')
		expect(publicEmptyState({ event: false, search: '  ' }).title).toBe('This gallery is empty')
	})
	it('invites guests to add the first photos to an upload gallery', () => {
		expect(publicEmptyState({ event: false, uploads: true })).toEqual({ title: 'No photos yet', text: 'Be the first to add photos with the button below.' })
	})
	it('names a folder instead of the whole gallery', () => {
		expect(publicEmptyState({ event: false, folder: true }).title).toBe('No photos in this folder')
	})
})
