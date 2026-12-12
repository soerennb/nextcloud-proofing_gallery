export type CullingShortcut
	= | { type: 'move'; delta: -1 | 1 }
	| { type: 'rating'; rating: number }
	| { type: 'toggle-pick' }
	| { type: 'toggle-reject' }
	| { type: 'undo' }
	| { type: 'toggle-selection' }
	| { type: 'toggle-color'; color: 'red' | 'yellow' | 'green' | 'blue' }
	| { type: 'clear-decision' }
	| { type: 'show-shortcuts' }

// The Lightroom convention: 6 to 9 toggle red, yellow, green and blue; purple has no key.
export const COLOR_SHORTCUTS = { red: '6', yellow: '7', green: '8', blue: '9' } as const
const COLOR_BY_KEY = Object.fromEntries(Object.entries(COLOR_SHORTCUTS).map(([color, key]) => [key, color])) as Record<string, keyof typeof COLOR_SHORTCUTS>

type ShortcutKey = Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey'> & Partial<Pick<KeyboardEvent, 'altKey' | 'shiftKey'>>

// Browser and system shortcuts such as Ctrl+P, Ctrl+X or Ctrl+0 stay untouched.
export function hasCommandModifier(event: ShortcutKey): boolean {
	return event.metaKey || event.ctrlKey || event.altKey === true
}

export function cullingShortcut(event: ShortcutKey): CullingShortcut | null {
	if (hasCommandModifier(event)) {
		const undo = event.key.toLowerCase() === 'z' && !event.shiftKey && !event.altKey
		return undo ? { type: 'undo' } : null
	}
	if (event.key === 'ArrowRight' || event.key === 'ArrowDown') return { type: 'move', delta: 1 }
	if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') return { type: 'move', delta: -1 }
	if (/^[0-5]$/.test(event.key)) return { type: 'rating', rating: Number(event.key) }
	if (COLOR_BY_KEY[event.key]) return { type: 'toggle-color', color: COLOR_BY_KEY[event.key] }
	if (event.key === '?') return { type: 'show-shortcuts' }
	if (event.key.toLowerCase() === 'u') return { type: 'clear-decision' }
	if (event.key.toLowerCase() === 'p') return { type: 'toggle-pick' }
	if (event.key.toLowerCase() === 'x') return { type: 'toggle-reject' }
	if (event.key === ' ') return { type: 'toggle-selection' }
	return null
}

// Culling alternates between mouse and keyboard: a click on a filmstrip photo, a rating or a
// colour leaves that button focused, and the shortcuts must keep working. Only typing, the
// button's own Space and Enter, arrow keys inside composite widgets and modal dialogs keep the key.
export function cullingShortcutApplies(event: Pick<KeyboardEvent, 'key'>, target: Element): boolean {
	if (target.matches('input, textarea, select, [contenteditable="true"]')) return false
	if (target.closest('.modal-container, [aria-modal="true"]')) return false
	const onControl = target.closest('button, a[href], [role="button"], summary') !== null
	if (onControl && (event.key === ' ' || event.key === 'Enter')) return false
	const composite = target.closest('[role="menu"], [role="listbox"], [role="radiogroup"], [role="tablist"], [role="slider"]') !== null
	if (composite && event.key.startsWith('Arrow')) return false
	return true
}
