import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'

for (const viewport of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'mobile', width: 390, height: 844 }]) {
	test(`upload albums offer guests a primary upload action without review mode (${viewport.name})`, async ({ baseURL, browser, request }) => {
		const stable = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
		const created = await request.post(`${api}?format=json`, { headers, data: { folderId: stable.folderId, title: `Guest uploads ${viewport.name} ${Date.now()}`, settings: { mode: 'presentation', publicLocale: 'en', delivery: { downloadScope: 'none', guestUploads: true } } } })
		expect(created.ok(), await created.text()).toBe(true)
		const { id } = await created.json() as { id: number }
		const context = await browser.newContext({ baseURL, viewport })
		try {
			const published = await request.post(`${api}/${id}/publish?format=json`, { headers, data: {} })
			expect(published.ok(), await published.text()).toBe(true)
			const token = (await published.json()).gallery.shareToken as string
			const page = await context.newPage()
			await page.goto(`/s/${token}`)

			const bar = page.locator('.guest-upload-bar')
			await expect(bar.getByText('Share your photos')).toBeVisible()
			await bar.getByRole('button', { name: 'Send photos' }).click()
			const name = page.getByRole('textbox', { name: 'Your name' })
			await expect(name).toBeFocused()
			await name.fill('Upload guest')
			await page.getByRole('button', { name: 'Continue' }).click()

			const chooser = bar.getByLabel('Choose photos')
			await expect(chooser).toBeAttached()
			// The focus moves on to the button that replaced "Send photos", not back to the start of the page.
			await expect(chooser).toBeFocused()
			await chooser.setInputFiles({ name: 'guest-upload.jpg', mimeType: 'image/jpeg', buffer: await readFile('tests/e2e/fixtures/kiosk.jpg') })
			await expect(bar.getByText('1 photo sent for review', { exact: true })).toBeVisible()

			const box = await bar.boundingBox()
			expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width)
			expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)

			const uploads = await request.get(`/ocs/v2.php/apps/proofing_gallery/api/v1/galleries/${id}/inbox?format=json`, { headers })
			expect(uploads.ok(), await uploads.text()).toBe(true)
			expect(JSON.stringify(await uploads.json())).toContain('guest-upload.jpg')
		} finally {
			await context.close()
			await request.delete(`${api}/${id}/publish?format=json`, { headers })
			await request.delete(`${api}/${id}?format=json`, { headers })
		}
	})
}
