export function handlePublicLightboxShortcut(event: KeyboardEvent, options: {
	step(direction: -1 | 1): void
	toggleShortcuts(): void
	toggleSlideshow(): void
	/** Like (L), select or keep (P) and set aside (X); returns false when the gallery does not offer it. */
	decide?(kind: 'like' | 'select' | 'reject'): boolean
}) {
	const targets = (selector: string) => event.composedPath().some(element => element instanceof Element && element.matches(selector))
	if (targets('input, textarea, select, [contenteditable]:not([contenteditable="false"]), video[controls]')) return
	if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
		event.preventDefault()
		options.step(event.key === 'ArrowLeft' ? -1 : 1)
	}
	const decision = ({ l: 'like', p: 'select', x: 'reject' } as const)[event.key.toLowerCase() as 'l' | 'p' | 'x']
	if (decision && !event.repeat && options.decide?.(decision)) event.preventDefault()
	if (event.key === '?' || (event.key === '/' && event.shiftKey)) options.toggleShortcuts()
	if (event.key === ' ' && !targets('button, a[href], ion-button, [role="button"]')) {
		event.preventDefault()
		if (!event.repeat) options.toggleSlideshow()
	}
}
