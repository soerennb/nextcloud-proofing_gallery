// Shared layout probe for the QA matrix scripts. `inspectLayout` runs inside the
// page (pass it to page.evaluate) and reports what blocks a person: horizontal
// overflow, elements outside the viewport, controls covered by other elements,
// small touch targets and controls without an accessible name.

/**
 * @param {{ mobile: boolean, root?: string }} options
 */
export function inspectLayout({ mobile, root = 'body' }) {
	const width = window.innerWidth
	const scope = document.querySelector(root) ?? document.body
	const describe = element => {
		const id = element.id ? `#${element.id}` : ''
		const cls = typeof element.className === 'string' && element.className.trim() ? `.${element.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''
		const label = (element.getAttribute('aria-label') || element.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)
		return `${element.tagName.toLowerCase()}${id}${cls}${label ? ` "${label}"` : ''}`
	}
	const visible = element => {
		// Closed <details> content is content-visibility: hidden but still reports a layout box.
		if (element.checkVisibility && !element.checkVisibility({ contentVisibilityAuto: true })) return false
		const style = getComputedStyle(element)
		if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false
		const rect = element.getBoundingClientRect()
		return rect.width > 0 && rect.height > 0
	}
	const clippedByAncestor = element => {
		for (let node = element.parentElement; node && node !== document.body; node = node.parentElement) {
			if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(node).overflowX)) return true
		}
		return false
	}
	const overflowing = []
	for (const element of scope.querySelectorAll('*')) {
		if (!visible(element)) continue
		const rect = element.getBoundingClientRect()
		// Screen-reader-only text sits off-screen on purpose (Nextcloud's hidden-visually, 1×1 px clips).
		if (rect.width <= 1 && rect.height <= 1) continue
		if ((rect.right > width + 1 || rect.left < -1) && !clippedByAncestor(element)) overflowing.push(`${describe(element)} [${Math.round(rect.left)}..${Math.round(rect.right)}]`)
		if (overflowing.length >= 8) break
	}
	const interactive = [...scope.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=switch], [role=checkbox], ion-button')]
		.filter(element => visible(element) && !element.closest('[aria-hidden="true"], [inert]') && !(element.tagName === 'INPUT' && element.type === 'file' && element.tabIndex < 0))
	const covered = []
	const small = []
	const unnamed = []
	for (const element of interactive.slice(0, 250)) {
		const own = element.getBoundingClientRect()
		// Screen-reader-only controls (a visually hidden file input) are reached through their visible label or button.
		if (own.width <= 1 && own.height <= 1) continue
		// A checkbox or radio inside a larger label is hit through that label.
		const wrapper = element.tagName === 'INPUT' ? element.closest('label') : null
		const rect = wrapper ? wrapper.getBoundingClientRect() : own
		const inViewport = rect.top >= 0 && rect.bottom <= window.innerHeight && rect.left >= 0 && rect.right <= width
		if (inViewport) {
			const target = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
			const label = target?.closest('label')
			const host = target?.getRootNode?.()?.host
			if (target && !element.contains(target) && !target.contains(element) && !(host && element.contains(host)) && !(label && (label.contains(element) || label.htmlFor === element.id))) {
				covered.push(`${describe(element)} ← ${describe(target)}`)
			}
		}
		if (mobile && (rect.width < 24 || rect.height < 24) && element.tagName !== 'A') small.push(`${describe(element)} ${Math.round(rect.width)}×${Math.round(rect.height)}`)
		// Ionic moves aria-label from the <ion-button> host into its shadow button.
		const name = element.shadowRoot?.querySelector('button, a')?.getAttribute('aria-label') || element.getAttribute('aria-label') || element.getAttribute('title') || element.textContent?.trim() || element.getAttribute('aria-labelledby') || (element.id && document.querySelector(`label[for="${element.id}"]`)) || element.closest('label')
		if (!name && element.tagName !== 'INPUT') unnamed.push(describe(element))
	}
	return {
		scrollWidth: document.documentElement.scrollWidth,
		width,
		horizontalOverflow: document.documentElement.scrollWidth > width + 1,
		overflowing,
		covered: covered.slice(0, 10),
		small: small.slice(0, 10),
		unnamed: unnamed.slice(0, 10),
	}
}

/** Waits until visible images in the viewport have decoded. */
export async function settle(page, extra = 350) {
	await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
	await page.waitForFunction(() => [...document.images].filter(image => image.getBoundingClientRect().top < window.innerHeight).every(image => image.complete), null, { timeout: 6000 }).catch(() => {})
	await page.waitForTimeout(extra)
}
