import { describe, expect, it } from 'vitest'

import { cullingShortcut } from './cullingShortcuts.ts'

type Modifiers = Partial<Record<'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey', boolean>>
function key(value: string, modifiers: Modifiers = {}) {
	return { key: value, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...modifiers }
}

describe('cullingShortcut', () => {
	it('undoes the last culling change with Ctrl+Z and Cmd+Z', () => {
		expect(cullingShortcut(key('z', { ctrlKey: true }))).toEqual({ type: 'undo' })
		expect(cullingShortcut(key('Z', { metaKey: true }))).toEqual({ type: 'undo' })
		expect(cullingShortcut(key('u', { ctrlKey: true }))).toBeNull()
		expect(cullingShortcut(key('z', { ctrlKey: true, shiftKey: true }))).toBeNull()
	})

	it('leaves browser shortcuts with Ctrl, Cmd or Alt alone', () => {
		for (const value of ['p', 'x', 'u', '0', '1', '5', '6', '9', 'ArrowRight', ' ']) {
			expect(cullingShortcut(key(value, { ctrlKey: true })), `Ctrl+${value}`).toBeNull()
			expect(cullingShortcut(key(value, { metaKey: true })), `Cmd+${value}`).toBeNull()
			expect(cullingShortcut(key(value, { altKey: true })), `Alt+${value}`).toBeNull()
		}
	})

	it('still rates, picks, rejects, moves and selects with plain keys', () => {
		expect(cullingShortcut(key('3'))).toEqual({ type: 'rating', rating: 3 })
		expect(cullingShortcut(key('P'))).toEqual({ type: 'toggle-pick' })
		expect(cullingShortcut(key('x'))).toEqual({ type: 'toggle-reject' })
		expect(cullingShortcut(key('ArrowLeft'))).toEqual({ type: 'move', delta: -1 })
		expect(cullingShortcut(key(' '))).toEqual({ type: 'toggle-selection' })
		expect(cullingShortcut(key('z'))).toBeNull()
	})

	it('toggles colour labels with 6 to 9, clears the decision with U and lists shortcuts with ?', () => {
		expect(cullingShortcut(key('6'))).toEqual({ type: 'toggle-color', color: 'red' })
		expect(cullingShortcut(key('7'))).toEqual({ type: 'toggle-color', color: 'yellow' })
		expect(cullingShortcut(key('8'))).toEqual({ type: 'toggle-color', color: 'green' })
		expect(cullingShortcut(key('9'))).toEqual({ type: 'toggle-color', color: 'blue' })
		expect(cullingShortcut(key('U'))).toEqual({ type: 'clear-decision' })
		expect(cullingShortcut(key('?', { shiftKey: true }))).toEqual({ type: 'show-shortcuts' })
	})
})
