import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'

for (const close of ['Escape', 'close button'] as const) {
	test(`sending asks for the name in the send form; closing it with the ${close} keeps the selection bar working`, async ({ baseURL, browser, request }) => {
		const stable = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
		const created = await request.post(`${api}?format=json`, { headers, data: { folderId: stable.folderId, title: `Selection identity ${Date.now()}`, settings: { mode: 'collaboration', publicLocale: 'en', review: { likes: false, comments: false, selections: true } } } })
		expect(created.ok(), await created.text()).toBe(true)
		const { id } = await created.json() as { id: number }
		const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 860 } })
		try {
			const published = await request.post(`${api}/${id}/publish?format=json`, { headers, data: {} })
			expect(published.ok(), await published.text()).toBe(true)
			const token = (await published.json()).gallery.shareToken as string
			const page = await context.newPage()
			const errors: string[] = []
			page.on('pageerror', error => errors.push(error.message))
			await page.goto(`/s/${token}`)
			await page.getByRole('button', { name: 'Choose photos' }).first().click()
			await page.getByRole('checkbox', { name: /^Choose / }).first().click()
			await expect(page.getByText('1 selected').first()).toBeVisible()
			await page.getByRole('button', { name: 'Send selection' }).click()
			// One form: the sender's name sits next to the message, and there is no selection name to invent.
			const sheet = page.locator('ion-modal.show-modal')
			await expect(sheet.getByRole('textbox', { name: 'Your name' })).toBeVisible()
			await expect(sheet.getByRole('textbox', { name: 'Selection name' })).toHaveCount(0)
			if (close === 'Escape') await page.keyboard.press('Escape')
			else await sheet.getByRole('button', { name: 'Close' }).click()
			await expect(page.locator('ion-modal.show-modal')).toHaveCount(0)
			await expect(page.getByText('1 selected').first()).toBeVisible()
			// The bar still responds: deselecting updates it, so it is not a stale copy.
			await page.getByRole('checkbox', { name: /^Choose / }).first().click()
			await expect(page.getByText('0 selected').first()).toBeVisible()
			await page.getByRole('checkbox', { name: /^Choose / }).first().click()
			await page.getByRole('button', { name: 'Send selection' }).click()
			// Sending without a name says so under the field instead of sending.
			await sheet.getByRole('button', { name: 'Send 1 photo' }).click()
			await expect(sheet.getByText('Please enter your name.')).toBeVisible()
			await sheet.getByRole('textbox', { name: 'Your name' }).fill('Katrin')
			await sheet.getByRole('button', { name: 'Send 1 photo' }).click()
			await expect(page.getByRole('dialog', { name: 'Thank you for your selection' })).toBeVisible()
			const selections = await request.get(`${api}/${id}/selections?format=json`, { headers })
			expect(selections.ok(), await selections.text()).toBe(true)
			expect(JSON.stringify(await selections.json())).toContain('Selection by Katrin')
			expect(errors).toEqual([])
		} finally {
			await context.close()
			await request.delete(`${api}/${id}/publish?format=json`, { headers })
			await request.delete(`${api}/${id}?format=json`, { headers })
		}
	})
}

test('Done choosing keeps an unsent selection that can be discarded', async ({ baseURL, browser, request }) => {
	const stable = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
	const created = await request.post(`${api}?format=json`, { headers, data: { folderId: stable.folderId, title: `Selection draft ${Date.now()}`, settings: { mode: 'collaboration', publicLocale: 'en', review: { likes: false, comments: false, selections: true } } } })
	expect(created.ok(), await created.text()).toBe(true)
	const { id } = await created.json() as { id: number }
	const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 860 } })
	try {
		const published = await request.post(`${api}/${id}/publish?format=json`, { headers, data: {} })
		expect(published.ok(), await published.text()).toBe(true)
		const token = (await published.json()).gallery.shareToken as string
		const page = await context.newPage()
		await page.goto(`/s/${token}`)
		await page.getByRole('button', { name: 'Choose photos' }).first().click()
		await page.getByRole('checkbox', { name: /^Choose / }).first().click()
		await page.getByRole('button', { name: 'Done choosing' }).click()
		await expect(page.getByRole('button', { name: 'Send selection' })).toHaveCount(0)
		await expect(page.getByText('1 photo chosen, not sent yet')).toBeVisible()
		await page.getByRole('button', { name: 'Continue choosing' }).click()
		await page.getByRole('button', { name: 'Clear selection' }).click()
		await expect(page.getByText('Selection of 1 photo discarded')).toBeVisible()
	} finally {
		await context.close()
		await request.delete(`${api}/${id}/publish?format=json`, { headers })
		await request.delete(`${api}/${id}?format=json`, { headers })
	}
})

test('the lightbox offers Feedback only when the gallery collects some', async ({ baseURL, browser, request }) => {
	const stable = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
	const created = await request.post(`${api}?format=json`, { headers, data: { folderId: stable.folderId, title: `Likes only ${Date.now()}`, settings: { mode: 'collaboration', publicLocale: 'en', review: { likes: true, comments: false, annotations: false, ratings: false, pick: false, selections: false } } } })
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
		await expect(lightbox.getByRole('button', { name: /^Feedback/ })).toHaveCount(0)
	} finally {
		await context.close()
		await request.delete(`${api}/${id}/publish?format=json`, { headers })
		await request.delete(`${api}/${id}?format=json`, { headers })
	}
})
