import { expect, test } from '@playwright/test'
import type { APIRequestContext, Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

async function create(request: APIRequestContext, folderId: number, title: string, settings: object) {
	const response = await request.post(`${api}?format=json`, { headers, data: { folderId, title: `${title} ${Date.now()}`, settings: { publicLocale: 'en', ...settings } } })
	expect(response.ok(), await response.text()).toBe(true)
	return await response.json() as { id: number; title: string }
}
async function publish(request: APIRequestContext, id: number) {
	const response = await request.post(`${api}/${id}/publish?format=json`, { headers, data: {} })
	expect(response.status(), await response.text()).toBe(200)
	return (await response.json()).gallery.shareToken as string
}
async function remove(request: APIRequestContext, id: number) {
	await request.delete(`${api}/${id}/publish?format=json`, { headers })
	await request.delete(`${api}/${id}?format=json`, { headers })
}
async function seededFolder() {
	return (JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }).folderId
}
async function login(page: Page) {
	await page.goto('/apps/proofing_gallery/')
	await page.getByRole('textbox', { name: /Account name/ }).fill('admin')
	await page.getByRole('textbox', { name: 'Password' }).fill('admin')
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await expect(page.getByRole('heading', { name: 'Galleries', level: 1 })).toBeVisible()
}

test('an upload gallery can be published before its first photo and invites guests to add one', async ({ page, request }, testInfo) => {
	const dav = `/remote.php/dav/files/admin/ProofingGalleryUploads-${randomUUID()}`
	expect((await request.fetch(dav, { method: 'MKCOL', headers })).status()).toBe(201)
	const xml = await request.fetch(dav, { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' }).then(response => response.text())
	const { id } = await create(request, Number(xml.match(/<(?:oc:)?fileid>(\d+)</)?.[1]), 'Empty uploads', { delivery: { guestUploads: true } })
	try {
		const token = await publish(request, id)
		for (const width of [1440, 390]) {
			await page.setViewportSize({ width, height: 844 })
			await page.goto(`/s/${token}`)
			await expect(page.getByText('No photos yet')).toBeVisible()
			await expect(page.getByRole('button', { name: 'Send photos' })).toBeVisible()
			expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
			await page.screenshot({ path: testInfo.outputPath(`uploads-${width}.png`) })
		}
	} finally {
		await remove(request, id)
		await request.delete(dav, { headers })
	}
})

test('a selection that could not be sent says so next to the button and can be sent again', async ({ browser, baseURL, request }, testInfo) => {
	const { id } = await create(request, await seededFolder(), 'Send failure', { mode: 'collaboration', review: { selections: true }, delivery: { downloadScope: 'all' } })
	const context = await browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, userAgent: iphone, hasTouch: true, isMobile: true })
	try {
		const token = await publish(request, id)
		const page = await context.newPage()
		await page.goto(`/s/${token}`)
		await page.getByRole('button', { name: 'Choose photos' }).first().click()
		await page.getByRole('checkbox', { name: /^Choose / }).first().click()
		// Ionic's iOS title used to lie over the buttons of the bar.
		const covered = await page.locator('.gallery-app-header ion-button:visible').evaluateAll(buttons => buttons.filter(button => {
			const box = button.getBoundingClientRect()
			const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
			return !hit || !button.contains(hit)
		}).length)
		expect(covered).toBe(0)
		await page.getByRole('button', { name: 'Send selection' }).click()
		const sheet = page.locator('ion-modal.show-modal')
		await sheet.getByRole('textbox', { name: 'Your name' }).fill('Katrin')
		await page.route('**/collaboration/selections*', route => route.fulfill({ status: 500, json: {} }))
		await sheet.getByRole('button', { name: 'Send 1 photo' }).click()
		await expect(sheet.getByRole('alert')).toHaveText('Your selection was not sent. Check your connection and try again.')
		await expect(sheet.getByRole('alert')).toBeInViewport()
		await page.screenshot({ path: testInfo.outputPath('send-failed.png') })
		await page.unroute('**/collaboration/selections*')
		await sheet.getByRole('button', { name: 'Send 1 photo' }).click()
		await page.getByRole('dialog', { name: 'Thank you for your selection' }).waitFor()
		await page.keyboard.press('Escape')
		// The sent message leads; the further selection is a compact second step that fits a phone.
		const again = page.getByRole('button', { name: 'Send another selection' })
		await expect(again).toBeInViewport()
		await page.waitForTimeout(600)
		await page.screenshot({ path: testInfo.outputPath('sent.png') })
		await page.goto(`/s/${token}`)
		await page.getByRole('button', { name: 'More options' }).first().click()
		await page.getByRole('button', { name: /^Download/ }).first().click()
		await expect(sheet.getByText('Download entire gallery')).toBeVisible()
		// Without a watermark in the gallery the option would promise something that never happens.
		await sheet.getByRole('combobox', { name: 'File size' }).selectOption('web-2048')
		await expect(sheet.getByText('Add the gallery watermark')).toHaveCount(0)
		await page.waitForTimeout(600)
		await page.screenshot({ path: testInfo.outputPath('downloads.png') })
	} finally {
		await context.close()
		await remove(request, id)
	}
})

test('publishing names a rejected password, Escape closes dialogs and notification changes save themselves', async ({ page, request }, testInfo) => {
	const { id, title } = await create(request, await seededFolder(), 'Studio recovery', {})
	try {
		await login(page)
		await page.goto(`/apps/proofing_gallery/#gallery/${id}/access`)
		await page.getByRole('button', { name: 'Publish gallery' }).first().click()
		const dialog = page.getByRole('dialog', { name: 'Share gallery' })
		await expect(dialog.getByRole('heading', { name: title })).toBeVisible()
		const password = dialog.getByLabel('Password (optional)')
		await password.fill('123')
		await page.route(`**/galleries/${id}/publish*`, route => route.fulfill({ status: 422, json: { code: 'password_rejected', message: 'Password needs to be at least 10 characters long' } }))
		await dialog.getByRole('button', { name: 'Publish gallery' }).click()
		await expect(dialog.getByRole('alert')).toHaveText('The gallery was not published. Choose another password.')
		await expect(password).toHaveAttribute('aria-invalid', 'true')
		await expect(password).toBeFocused()
		await page.screenshot({ path: testInfo.outputPath('password.png') })
		await page.keyboard.press('Escape')
		await expect(dialog).toHaveCount(0)
		await page.unroute(`**/galleries/${id}/publish*`)
		// The real server answers the same way.
		const rejected = await request.post(`${api}/${id}/publish?format=json`, { headers, data: { password: '123' } })
		expect(rejected.status()).toBe(422)
		expect((await rejected.json()).code).toBe('password_rejected')

		await page.goto(`/apps/proofing_gallery/#gallery/${id}/team`)
		await expect(page.getByText('Changes are saved automatically.')).toBeVisible()
		await page.getByRole('switch', { name: 'Email digest' }).press('Space')
		await expect(page.locator('.notification-actions__state')).toHaveText('Saved')
		const select = page.locator('[name="notificationFrequency"]')
		expect(await select.evaluate(node => getComputedStyle(node).backgroundImage)).toContain('data:image/svg+xml')
		await select.scrollIntoViewIfNeeded()
		await page.screenshot({ path: testInfo.outputPath('notifications.png') })
		const saved = await request.get(`${api}/${id}/notification-subscriptions?format=json`, { headers })
		expect((await saved.json()).items[0].channels.email.enabled).toBe(true)
	} finally { await remove(request, id) }
})
