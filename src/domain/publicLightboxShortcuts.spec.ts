import { describe, expect, it, vi } from 'vitest'

import { handlePublicLightboxShortcut } from './publicLightboxShortcuts.ts'

function press(key: string, target: Element = document.body, decide = vi.fn(() => true)) {
	const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
	target.addEventListener('keydown', current => handlePublicLightboxShortcut(current as KeyboardEvent, { step: vi.fn(), toggleShortcuts: vi.fn(), toggleSlideshow: vi.fn(), decide }), { once: true })
	target.dispatchEvent(event)
	return { event, decide }
}

describe('public lightbox decision shortcuts', () => {
	it('maps L, P and X to like, select and set aside', () => {
		expect(press('l').decide).toHaveBeenCalledWith('like')
		expect(press('P').decide).toHaveBeenCalledWith('select')
		const { event, decide } = press('x')
		expect(decide).toHaveBeenCalledWith('reject')
		expect(event.defaultPrevented).toBe(true)
	})

	it('leaves the key alone when the gallery does not offer the decision', () => {
		const { event } = press('x', document.body, vi.fn(() => false))
		expect(event.defaultPrevented).toBe(false)
	})

	it('never decides while the guest types a comment', () => {
		const textarea = document.createElement('textarea')
		document.body.append(textarea)
		expect(press('l', textarea).decide).not.toHaveBeenCalled()
		textarea.remove()
	})
})
