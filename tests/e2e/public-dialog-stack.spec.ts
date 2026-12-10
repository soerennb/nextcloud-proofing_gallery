import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'

test('liking without an identity opens only the guest dialog, and Escape closes just that dialog', async ({ baseURL, browser, request }) => {
	const stable = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
	const created = await request.post(`${api}?format=json`, { headers, data: { folderId: stable.folderId, title: `Dialog stack ${Date.now()}`, settings: { mode: 'collaboration', publicLocale: 'en', review: { likes: true, comments: true, selections: false } } } })
	expect(created.ok(), await created.text()).toBe(true)
	const { id } = await created.json() as { id: number }
	const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 860 } })
	try {
		const published = await request.post(`${api}/${id}/publish?format=json`, { headers, data: {} })
		expect(published.ok(), await published.text()).toBe(true)
		const token = (await published.json()).gallery.shareToken as string
		const page = await context.newPage()
		await page.goto(`/s/${token}`)
		await page.getByRole('button', { name: /^Open / }).first().click()
		const lightbox = page.getByRole('dialog').first()
		await expect(lightbox.getByRole('button', { name: 'Like' })).toBeVisible()

		await lightbox.getByRole('button', { name: 'Like' }).click()
		const name = page.getByRole('textbox', { name: 'Your name' })
		await expect(name).toBeFocused()
		await expect(page.locator('ion-modal.show-modal')).toHaveCount(1)

		await page.keyboard.press('Escape')
		await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
		await expect(page).toHaveURL(/[?&]photo=/)
		await expect(lightbox.getByRole('button', { name: 'Like' })).toBeVisible()

		await page.keyboard.press('Escape')
		await expect(page).not.toHaveURL(/[?&]photo=/)
	} finally {
		await context.close()
		await request.delete(`${api}/${id}/publish?format=json`, { headers })
		await request.delete(`${api}/${id}?format=json`, { headers })
	}
})
