import { expect, test } from '@playwright/test'
import type { Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { decodeImages } from './images.ts'

async function expectFocusRing(control: Locator) {
	await expect(control).toBeFocused()
	expect(await control.evaluate(element => {
		const ring = getComputedStyle(element, '::after')
		return {
			keyboardFocus: element.matches(':focus-visible'),
			border: [ring.borderTopWidth, ring.borderTopStyle, ring.borderTopColor],
			outline: [ring.outlineWidth, ring.outlineStyle, ring.outlineColor],
		}
	})).toEqual({
		keyboardFocus: true,
		border: ['2px', 'solid', 'rgb(255, 255, 255)'],
		outline: ['2px', 'solid', 'rgb(0, 0, 0)'],
	})
}

for (const { width, layout } of [
	{ width: 1440, layout: 'grid' },
	{ width: 390, layout: 'grid' },
	{ width: 1440, layout: 'masonry' },
	{ width: 390, layout: 'list' },
] as const) {
	test(`${layout} selection keeps complete borders and stable geometry at ${width}px`, async ({ page, baseURL }) => {
		const mobile = width === 390
		await page.setViewportSize({ width, height: 900 })
		await page.emulateMedia({ colorScheme: mobile ? 'dark' : 'light' })
		const { token } = JSON.parse(await readFile(path.join(process.cwd(), 'test-results-e2e-state.json'), 'utf8')) as { token: string }
		await page.goto(`${baseURL}/s/${token}?view=${layout}`)
		await page.locator(`.media-grid--${layout}`).waitFor()
		await page.locator('.media-tile').first().waitFor()
		await page.locator('.media-tile__open img').first().waitFor()
		await decodeImages(page.locator('.media-tile__open img'))
		const bar = page.locator('#public-selection-bar')
		await expect(bar.locator('.selection-bar__primary')).toHaveText('Choose photos')
		await expect(bar.locator('.selection-bar__summary')).toHaveText('Mark your favourites, then send them.')
		// Make the fixture image uniformly dark or light while preserving its geometry.
		await page.addStyleTag({ content: `.media-grid .media-tile__open img { filter: brightness(0)${mobile ? '' : ' invert(1)'} !important; }` })
		await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
		await page.getByRole('button', { name: 'More options', exact: true }).click()
		await page.locator('.gallery-action-sheet').getByRole('button', { name: 'Choose photos', exact: true }).click()

		const tile = page.locator('.media-tile:not(.media-tile--folder)').first()
		const select = tile.getByRole('checkbox')
		const controlGeometry = () => select.evaluate(element => {
			const control = element.getBoundingClientRect()
			const tile = element.closest('.media-tile')!.getBoundingClientRect()
			return { x: control.x - tile.x, y: control.y - tile.y, width: control.width, height: control.height }
		})
		await select.scrollIntoViewIfNeeded()
		const controlBefore = await controlGeometry()
		const before = await tile.boundingBox()
		const gridBefore = await page.locator('.media-grid').boundingBox()
		await tile.hover()
		const hoverFrame = await tile.evaluate(element => getComputedStyle(element, '::after').boxShadow)
		await select.click()
		await expect(select).toHaveAttribute('aria-checked', 'true')
		await expect(select).toHaveCSS('color', 'rgb(0, 0, 0)')
		const selectedFrame = await tile.evaluate(element => getComputedStyle(element, '::after').boxShadow)
		expect(selectedFrame).not.toBe(hoverFrame)
		await page.mouse.move(0, 0)
		expect(await tile.evaluate(element => getComputedStyle(element, '::after').boxShadow)).toBe(selectedFrame)
		await tile.hover()
		expect(await tile.evaluate(element => getComputedStyle(element, '::after').boxShadow)).toBe(selectedFrame)

		const circle = (await select.boundingBox())!
		const tick = (await select.locator('svg').boundingBox())!
		expect(circle.width).toBe(28)
		expect(circle.height).toBe(28)
		expect(tick.x + tick.width / 2).toBeCloseTo(circle.x + circle.width / 2, 1)
		expect(tick.y + tick.height / 2).toBeCloseTo(circle.y + circle.height / 2, 1)
		const open = tile.locator('.media-tile__open')
		// While choosing, each photo is one tab stop: the checkbox.
		await expect(open).toHaveAttribute('tabindex', '-1')
		expect(await tile.evaluate(element => ({ top: element.scrollTop, left: element.scrollLeft }))).toEqual({ top: 0, left: 0 })
		const openBox = (await open.boundingBox())!
		if (layout === 'list') {
			expect(openBox.x).toBe(before!.x)
			expect(openBox.y).toBe(before!.y)
			expect(openBox.width).toBe(before!.width)
			expect(openBox.height).toBeCloseTo(before!.height - 1)
		} else expect(openBox).toEqual(await tile.boundingBox())
		expect(await open.locator('img').evaluate(element => getComputedStyle(element).objectFit)).toBe(layout === 'list' ? 'contain' : 'cover')
		expect(await tile.boundingBox()).toEqual(before)
		expect(await page.locator('.media-grid').boundingBox()).toEqual(gridBefore)
		await select.press('Shift+Tab')
		await expect(open).not.toBeFocused()
		await page.keyboard.press('Tab')
		await expectFocusRing(select)
		await page.keyboard.press('Space')
		await expect(select).toHaveAttribute('aria-checked', 'false')
		await expectFocusRing(select)
		expect(await controlGeometry()).toEqual(controlBefore)
		expect(await tile.evaluate(element => ({ top: element.scrollTop, left: element.scrollLeft }))).toEqual({ top: 0, left: 0 })

		await page.emulateMedia({ forcedColors: 'active' })
		await page.keyboard.press('Space')
		await expect(select).toHaveAttribute('aria-checked', 'true')
		const forcedFrame = () => tile.evaluate(element => {
			const frame = getComputedStyle(element, '::after')
			return { shadow: frame.boxShadow, style: frame.outlineStyle, width: frame.outlineWidth, offset: frame.outlineOffset }
		})
		expect(await forcedFrame()).toEqual({ shadow: 'none', style: 'solid', width: '4px', offset: '-4px' })
		await select.click()
		await expect(select).toHaveAttribute('aria-checked', 'false')
		expect((await forcedFrame()).style).toBe('none')
	})
}

for (const { width, touch } of [{ width: 1440, touch: false }, { width: 390, touch: true }] as const) {
	test(`lightbox decision bar chooses photos by ${touch ? 'touch' : 'keyboard'} at ${width}px`, async ({ browser, baseURL }) => {
		const context = await browser.newContext({ baseURL, viewport: { width, height: 900 }, hasTouch: touch, isMobile: touch })
		const page = await context.newPage()
		try {
			const { token } = JSON.parse(await readFile(path.join(process.cwd(), 'test-results-e2e-state.json'), 'utf8')) as { token: string }
			await page.goto(`/s/${token}`)
			await page.locator('.media-tile__open').first().click()
			const bar = page.getByRole('group', { name: 'Your choice for this photo' })
			await expect(bar).toBeVisible()
			const choose = bar.getByRole('button', { name: 'Choose' })
			await expect(choose).toHaveAttribute('aria-pressed', 'false')
			if (touch) await choose.tap()
			else await page.keyboard.press('p')
			await expect(choose).toHaveAttribute('aria-pressed', 'true')
			await expect(bar.locator('[aria-live="polite"]')).toHaveText(/In your selection · 1 selected/)
			await expect(bar).toContainText('1 selected')

			// The bar sits inside the viewport, below the photo, and never widens the page.
			const box = (await bar.boundingBox())!
			expect(box.x).toBeGreaterThanOrEqual(0)
			expect(box.x + box.width).toBeLessThanOrEqual(width)
			expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
			const photo = page.locator('.pswp__item[aria-hidden="false"] .proofing-zoom-image, .pswp__item[aria-hidden="false"] img').first()
			if (await photo.count()) expect((await photo.boundingBox())!.y + (await photo.boundingBox())!.height).toBeLessThanOrEqual(box.y + 1)

			if (touch) await choose.tap()
			else await page.keyboard.press('P')
			await expect(choose).toHaveAttribute('aria-pressed', 'false')
			if (!touch) {
				// Tab walks through the viewer's controls instead of standing still.
				const reached = new Set<string>()
				for (let step = 0; step < 14; step++) {
					await page.keyboard.press('Tab')
					reached.add(await page.evaluate(() => {
						const host = document.activeElement
						// Ionic buttons carry their name on the native button in the shadow root.
						const active = host?.shadowRoot?.activeElement ?? host
						return active?.getAttribute('aria-label') ?? active?.textContent?.trim() ?? ''
					}))
				}
				expect(reached.size).toBeGreaterThan(4)
				expect([...reached]).toEqual(expect.arrayContaining(['Close', 'Choose']))
				// The help names only the keys this gallery answers, in the bar's own words.
				await page.keyboard.press('?')
				const help = page.locator('.lightbox-shortcuts')
				await expect(help.locator('dd', { hasText: /^Choose$/ })).toBeVisible()
				await expect(help.getByText(/Like|Set aside|Keep/)).toHaveCount(0)
				await page.keyboard.press('Escape')
				await expect(help).toBeHidden()
			}
			await page.keyboard.press('Escape')
			await expect(page.getByRole('contentinfo')).toContainText('0 selected')
		} finally {
			await context.close()
		}
	})
}

test('a public search without results says so, Escape closes it, and closed sheets return the focus', async ({ browser, baseURL }) => {
	const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 } })
	const page = await context.newPage()
	try {
		const { token } = JSON.parse(await readFile(path.join(process.cwd(), 'test-results-e2e-state.json'), 'utf8')) as { token: string }
		await page.goto(`/s/${token}`)
		await expect(page.locator('.media-tile__open').first()).toBeVisible()
		await page.getByRole('button', { name: 'Search photos' }).click()
		const field = page.getByRole('searchbox', { name: 'Search by file name' })
		await expect(field).toBeFocused()
		await page.keyboard.type('zzz-no-such-photo')
		await expect(page.getByRole('heading', { name: 'No photos match “zzz-no-such-photo”' })).toBeVisible()
		await expect(page.getByText('This gallery is empty')).toHaveCount(0)
		await page.getByRole('button', { name: 'Clear search' }).click()
		await expect(page.locator('.media-tile__open').first()).toBeVisible()
		await expect(field).toHaveValue('')
		// Escape clears the query, closes the field and returns the focus to the search button.
		await field.fill('zzz')
		await expect(page.getByRole('heading', { name: 'No photos match “zzz”' })).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(field).toHaveCount(0)
		await expect(page.locator('.media-tile__open').first()).toBeVisible()
		const focusedName = () => page.evaluate(() => {
			const host = document.activeElement
			return (host?.shadowRoot?.activeElement ?? host)?.getAttribute('aria-label')
		})
		await expect.poll(focusedName).toBe('Search photos')

		// A sheet opened from the options menu returns the focus to the menu button.
		await page.getByRole('button', { name: 'More options' }).click()
		await page.getByRole('button', { name: 'View and order', exact: true }).click()
		await expect(page.getByText('Layout', { exact: true })).toBeVisible()
		await page.keyboard.press('Escape')
		await expect(page.getByText('Layout', { exact: true })).toBeHidden()
		await expect.poll(focusedName).toBe('More options')
	} finally {
		await context.close()
	}
})
