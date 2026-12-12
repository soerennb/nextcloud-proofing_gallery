import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'

for (const viewport of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
	test(`a cinematic cover opens on the automatic preview image with the header over it (${viewport.name})`, async ({ baseURL, browser, request }) => {
		const stable = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
		const created = await request.post(`${api}?format=json`, { headers, data: { folderId: stable.folderId, title: `Hero ${viewport.name} ${Date.now()}`, settings: { publicLocale: 'en', presentation: { openerStyle: 'cinematic', heroSource: 'cover', titleMode: 'large' } } } })
		expect(created.ok(), await created.text()).toBe(true)
		const { id } = await created.json() as { id: number }
		const context = await browser.newContext({ baseURL, viewport, hasTouch: viewport.name === 'mobile', reducedMotion: 'reduce' })
		try {
			const published = await request.post(`${api}/${id}/publish?format=json`, { headers, data: {} })
			expect(published.ok(), await published.text()).toBe(true)
			const token = (await published.json()).gallery.shareToken as string
			const page = await context.newPage()
			await page.goto(`/s/${token}`)

			const hero = page.locator('.gallery-hero')
			await expect(hero).toBeVisible()
			await expect(hero.locator('.gallery-hero__image')).toHaveJSProperty('complete', true)
			await expect(hero.getByRole('heading', { level: 1 })).toContainText('Hero')
			await expect(page.locator('ion-header.gallery-app-header--over-hero')).toHaveCount(1)
			expect((await hero.boundingBox())?.y).toBeLessThanOrEqual(1)
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

			await hero.getByRole('button', { name: 'View photos' }).click()
			await expect(page.getByRole('button', { name: /^Open / }).first()).toBeInViewport()
		} finally {
			await context.close()
			await request.delete(`${api}/${id}/publish?format=json`, { headers })
			await request.delete(`${api}/${id}?format=json`, { headers })
		}
	})
}

test('a completed gallery says so on the phone cover, with the download in the first view', async ({ baseURL, browser, request }) => {
	const stable = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
	const created = await request.post(`${api}?format=json`, { headers, data: { folderId: stable.folderId, title: `Hero ready ${Date.now()}`, settings: { publicLocale: 'en', presentation: { openerStyle: 'cinematic', heroSource: 'cover', titleMode: 'large' }, delivery: { downloadScope: 'all' } } } })
	expect(created.ok(), await created.text()).toBe(true)
	const { id } = await created.json() as { id: number }
	const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' })
	try {
		const published = await request.post(`${api}/${id}/publish?format=json`, { headers, data: {} })
		expect(published.ok(), await published.text()).toBe(true)
		const token = (await published.json()).gallery.shareToken as string
		expect((await request.post(`${api}/${id}/complete?format=json`, { headers })).ok()).toBe(true)
		const page = await context.newPage()
		await page.goto(`/s/${token}`)
		const hero = page.locator('.gallery-hero')
		await expect(hero.getByText('Your photos are ready')).toBeInViewport()
		await expect(hero.getByRole('button', { name: 'Download all photos' })).toBeInViewport()
		// The hero image is requested uncropped, so the focus point decides what a tall screen shows.
		expect(await hero.locator('.gallery-hero__image').getAttribute('src')).toContain('mode=fit')
		await expect(page.getByRole('button', { name: 'Download all photos' })).toHaveCount(1)
		// The cover carries the message and the download: no second card, no header download.
		await expect(page.getByText('Your photos are ready')).toHaveCount(1)
		await expect(page.locator('.gallery-app-header__main-action')).toHaveCount(0)
		expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
		await page.screenshot({ path: 'test-results/hero-ready-390.png' })
	} finally {
		await context.close()
		await request.delete(`${api}/${id}/publish?format=json`, { headers })
		await request.delete(`${api}/${id}?format=json`, { headers })
	}
})
