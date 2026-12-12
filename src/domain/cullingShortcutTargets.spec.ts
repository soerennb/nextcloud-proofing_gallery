import { describe, expect, it } from 'vitest'

import { cullingShortcutApplies } from './cullingShortcuts.ts'

function render(html: string): HTMLElement {
	document.body.innerHTML = html
	return document.querySelector<HTMLElement>('#target')!
}

describe('cullingShortcutApplies', () => {
	it('keeps shortcuts working after a click left a filmstrip or rating button focused', () => {
		const button = render('<nav><button id="target">Photo 5</button></nav>')
		for (const key of ['ArrowRight', 'ArrowLeft', 'p', 'x', '3', '7', 'u', '?']) expect(cullingShortcutApplies({ key }, button)).toBe(true)
	})

	it('leaves Space and Enter to the focused button', () => {
		const button = render('<button id="target">Pick</button>')
		expect(cullingShortcutApplies({ key: ' ' }, button)).toBe(false)
		expect(cullingShortcutApplies({ key: 'Enter' }, button)).toBe(false)
	})

	it('never takes keys from fields', () => {
		for (const html of ['<input id="target">', '<textarea id="target"></textarea>', '<select id="target"></select>', '<div id="target" contenteditable="true"></div>']) {
			expect(cullingShortcutApplies({ key: 'p' }, render(html))).toBe(false)
		}
	})

	it('leaves arrow keys to menus, lists, radio groups and tabs, but not letters', () => {
		const option = render('<div role="radiogroup"><button id="target" role="radio">Name</button></div>')
		expect(cullingShortcutApplies({ key: 'ArrowDown' }, option)).toBe(false)
		expect(cullingShortcutApplies({ key: 'p' }, option)).toBe(true)
	})

	it('ignores keys inside modal dialogs', () => {
		expect(cullingShortcutApplies({ key: 'p' }, render('<div class="modal-container"><button id="target">OK</button></div>'))).toBe(false)
		expect(cullingShortcutApplies({ key: 'x' }, render('<div role="dialog" aria-modal="true"><button id="target">OK</button></div>'))).toBe(false)
	})
})
