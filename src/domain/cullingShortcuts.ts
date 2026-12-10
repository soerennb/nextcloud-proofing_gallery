export type CullingShortcut
	= | { type: 'move'; delta: -1 | 1 }
	| { type: 'rating'; rating: number }
	| { type: 'toggle-pick' }
	| { type: 'toggle-reject' }
	| { type: 'undo' }
	| { type: 'toggle-selection' }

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
	if (event.key.toLowerCase() === 'p') return { type: 'toggle-pick' }
	if (event.key.toLowerCase() === 'x') return { type: 'toggle-reject' }
	if (event.key === ' ') return { type: 'toggle-selection' }
	return null
}
