import { execFile } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { expect, test, type Page } from '@playwright/test'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const galleries = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'

async function login(page: Page) {
	await page.goto('/apps/proofing_gallery/')
	await page.getByRole('textbox', { name: /Account name/ }).fill('admin')
	await page.getByRole('textbox', { name: 'Password' }).fill('admin')
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await expect(page.getByRole('heading', { name: 'Galleries', level: 1 })).toBeVisible()
}

test('culling follows keyboard focus and finishes a partial index in place', async ({ page, request }) => {
	test.setTimeout(120_000)
	const { largeFolderId, largeImageCount, largeExtension } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
	await login(page)
	const created = await request.post(`${galleries}?format=json`, { headers, data: { folderId: largeFolderId, title: 'E2E culling progress' } })
	expect(created.status()).toBe(201)
	const { id } = await created.json()
	try {
		await page.goto(`/apps/proofing_gallery/#gallery/${id}/overview`)
		await expect(page.getByRole('button', { name: 'Publish gallery', exact: true })).toBeVisible()
		await expect(page.locator('.status-panel')).toContainText('Check link protection and download permissions')
		await page.goto(`/apps/proofing_gallery/#gallery/${id}/cull`)
		const strip = page.locator('.culling-filmstrip')
		const photos = strip.locator('.filmstrip-item__focus')
		await photos.first().click()
		await page.keyboard.press('ArrowRight')
		await expect(photos.nth(1)).toBeFocused()
		await page.keyboard.press('Enter')
		await expect(photos.nth(1)).toHaveAttribute('aria-current', 'true')
		await page.keyboard.press('Tab')
		const select = strip.locator('article').nth(1).getByRole('button', { name: /^Select / })
		await expect(select).toBeFocused()
		await page.keyboard.press('Enter')
		await expect(select).toHaveAttribute('aria-pressed', 'true')
		if (largeImageCount === 500) {
			await expect(page.locator('.culling-header')).toContainText('Indexing photos')
			const occ = async (...args: string[]) => (await promisify(execFile)('docker', ['compose', 'exec', '-T', '--user', 'www-data', 'nextcloud', 'php', 'occ', ...args])).stdout
			// Cron can already have claimed the continuation. Only run a pending
			// job belonging to this fixture, then assert the result in the open UI.
			const jobs: Array<{ id: string, class: string, argument: string }> = JSON.parse(await occ('background-job:list', '--limit=1000', '--output=json'))
			const job = jobs.find(row => {
				if (!row.class.endsWith('\\RebuildMediaIndexJob')) return false
				const args = JSON.parse(row.argument)
				return args.galleryId === id && args.continuation === true
			})
			if (job) await occ('background-job:execute', job.id)
			await expect(page.locator('.culling-header')).toContainText('of 500 reviewed', { timeout: 25_000 })
			await expect(photos.nth(1)).toHaveAttribute('aria-current', 'true')
			await expect(select).toHaveAttribute('aria-pressed', 'true')
		}
		const lastName = 'mobile-' + String(largeImageCount).padStart(largeImageCount > 99 ? 4 : 2, '0') + '.' + largeExtension
		const lastPhoto = strip.getByRole('button', { name: 'Focus ' + lastName, exact: true })
		for (const width of [1440, 390]) {
			await page.setViewportSize({ width, height: 844 })
			await expect(strip).toHaveClass(width === 390 ? /filmstrip--bottom/ : /filmstrip--side/)
			if (width === 390) await expect(lastPhoto).toBeInViewport()
			await expect.poll(async () => {
				await strip.evaluate(el => el.scrollTo(el.scrollWidth, el.scrollHeight))
				return lastPhoto.count()
			}, { timeout: 15_000 }).toBe(1)
			await lastPhoto.click()
			await expect(lastPhoto).toHaveAttribute('aria-current', 'true')
			await expect(strip).toBeInViewport({ ratio: 1 })
			expect(await page.locator('.culling-workspace').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
		}
		const batch = `**/galleries/${id}/media/cull/batch*`
		let original: unknown
		await page.route(batch, route => {
			original = route.request().postDataJSON().items.map((item: { fileId: number }) => item.fileId)
			return route.fulfill({ status: 503, json: {} })
		}, { times: 1 })
		await lastPhoto.focus()
		await page.keyboard.press('p')
		const retry = page.getByRole('button', { name: 'Not saved · Try again' })
		await expect(retry).toBeInViewport({ ratio: 1 })
		await strip.locator('article').last().getByRole('button', { name: /^Select / }).click()
		const saved = page.waitForResponse(r => r.url().includes('/media/cull/batch'))
		await retry.click()
		const result = await saved
		expect(result.ok()).toBe(true)
		expect(result.request().postDataJSON().items.map((item: { fileId: number }) => item.fileId)).toEqual(original)
		await expect(retry).toHaveCount(0)
	} finally { await request.delete(`${galleries}/${id}?format=json`, { headers }) }
})

/** Phones keep Download in More options, so the title stays readable. */
async function openDownloads(page: Page, width: number) {
	if (width === 390) {
		await page.getByRole('button', { name: 'More options' }).click()
		await page.locator('.gallery-action-sheet').getByRole('button', { name: 'Download', exact: true }).click()
	} else await page.getByRole('button', { name: 'Download', exact: true }).click()
}

for (const width of [390, 1440]) {
	test(`selected download keeps sizes and gallery access at ${width}px`, async ({ page }) => {
		const { token } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
		await page.setViewportSize({ width, height: 844 })
		await page.goto(`/s/${token}`)
		await page.locator('#public-selection-bar').getByRole('button', { name: 'Choose photos' }).click()
		await page.locator('.media-tile:not(.media-tile--folder)').first().getByRole('checkbox').click()
		await page.getByRole('button', { name: 'Download selected photos' }).click()
		const size = page.locator('select').filter({ hasText: 'Original file' })
		await expect(size).toHaveValue(width === 390 ? 'web-2048' : 'original')
		await size.selectOption('original')
		await expect(page.getByRole('button', { name: /Download entire gallery/ })).toBeVisible()
		await page.getByRole('button', { name: 'Close', exact: true }).click()
		await expect(page.locator('.gallery-app-header__selection').getByRole('button', { name: 'Download' })).toHaveCount(0)
		await page.getByRole('button', { name: 'Done choosing' }).click()
		await page.getByRole('button', { name: 'More options' }).click()
		await page.locator('.gallery-action-sheet').getByRole('button', { name: 'Download', exact: true }).click()
		await expect(size).toHaveValue('original')
		await page.getByRole('button', { name: /Change selection/ }).click()
		const bar = page.locator('#public-selection-bar')
		await expect(bar).toContainText('1 selected')
		await expect(bar.locator('.selection-bar__primary')).toHaveText('Download')
		await bar.getByRole('button', { name: 'Download selected photos' }).click()
		await expect(size).toHaveValue('original')
		const download = page.waitForEvent('download')
		await page.getByRole('button', { name: /Download 1 selected photo/ }).click()
		expect(new URL((await download).url()).searchParams.get('preset') ?? 'original').toBe('original')
	})

	test(`selection resumes without sending at ${width}px`, async ({ page, request }) => {
		const { largeFolderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
		const created = await request.post(`${galleries}?format=json`, {
			headers, data: { folderId: largeFolderId, title: 'E2E shared selection', settings: { mode: 'collaboration', publicLocale: 'en' } },
		})
		expect(created.status()).toBe(201)
		const { id } = await created.json()
		try {
			const published = await request.post(`${galleries}/${id}/publish?format=json`, { headers, data: { downloadScope: 'all' } })
			const { gallery } = await published.json()
			await page.setViewportSize({ width, height: 844 })
			await page.goto(`/s/${gallery.shareToken}`)
			const bar = page.locator('#public-selection-bar')
			await openDownloads(page, width)
			await page.locator('.gallery-sheet__downloads').getByRole('button', { name: /Choose photos/ }).click()
			await page.locator('.media-tile:not(.media-tile--folder)').first().getByRole('checkbox').click()
			let sends = 0
			page.on('request', req => { if (req.method() === 'POST' && req.url().includes('/selections')) sends++ })
			await page.locator('.media-tile:not(.media-tile--folder)').nth(1).getByRole('checkbox').click()
			await page.reload()
			await expect(bar).toContainText('2 selected')
			await expect(bar.locator('.selection-bar__primary')).toHaveText('Download')
			await page.evaluate(() => sessionStorage.clear())
			await page.reload()
			await expect(bar.locator('.selection-bar__primary')).toHaveText('Review selection')
			await bar.locator('.selection-bar__primary').click()
			await page.reload()
			await expect(bar).toContainText('2 selected')
			await expect(bar.locator('.selection-bar__primary')).toHaveText('Send selection')
			expect(sends).toBe(0)
		} finally { await request.delete(`${galleries}/${id}?format=json`, { headers }) }
	})
}

test('administrator can retry group lookup and review pending changes across sections', async ({ page }) => {
	await login(page)
	await page.setViewportSize({ width: 390, height: 844 })
	await page.route('**/cloud/groups/details*', route => route.fulfill({ status: 503, json: {} }), { times: 1 })
	await page.goto('/settings/admin/proofing_gallery')
	const app = page.locator('#proofing-gallery-admin')
	const retry = app.getByRole('button', { name: 'Try again' })
	await expect(retry).toBeVisible()
	const response = page.waitForResponse(r => r.url().includes('/cloud/groups/details') && r.ok())
	await retry.click()
	await response
	await expect(retry).toHaveCount(0)
	const comments = app.locator('[data-setting="comments"]')
	const annotations = app.getByRole('switch', { name: /^Image annotations/ })
	await expect(annotations).toBeChecked()
	await app.getByText('Comments', { exact: true }).click()
	await expect(annotations).toBeDisabled()
	await expect(annotations).not.toBeChecked()
	const sections = app.getByRole('combobox', { name: 'Proofing Gallery settings' })
	await page.route('**/api/v1/admin/settings*', route => route.fulfill({ status: 503, json: {} }), { times: 1 })
	await sections.selectOption('operations')
	await expect(app.getByText('Refresh failed. The status below may be out of date.')).toBeVisible()
	await app.getByRole('button', { name: 'Try again' }).click()
	await expect(app.getByText('Refresh failed. The status below may be out of date.')).toHaveCount(0)
	const bar = app.locator('.settings-save-bar')
	await bar.locator('summary').click()
	await bar.getByRole('button', { name: 'Comments On → Off' }).click()
	await expect(comments).toBeInViewport()
	expect(await comments.evaluate(el => el.contains(document.activeElement))).toBe(true)
	const dialog = page.waitForEvent('dialog')
	await page.evaluate(() => { setTimeout(() => location.reload(), 0) })
	const warning = await dialog
	expect(warning.type()).toBe('beforeunload')
	await warning.dismiss()
	await sections.selectOption('security')
	const limit = app.locator('[data-setting="maxGuestSessionsPerGallery"]')
	await limit.fill('')
	await expect(limit).toHaveValue('')
	await expect(limit).toHaveAttribute('aria-invalid', 'true')
	await sections.selectOption('general')
	await expect(bar).toContainText('Errors (1)')
	await bar.getByRole('button', { name: 'Review errors' }).click()
	await expect(limit).toBeFocused()
	await expect(limit).toHaveValue('')
	await limit.fill('100001')
	await expect(limit).toHaveAttribute('aria-invalid', 'true')
	await limit.fill('9999')
	await expect(limit).toHaveAttribute('aria-invalid', 'false')
	await bar.getByRole('button', { name: 'Discard' }).click()
	const discard = page.getByRole('dialog', { name: 'Discard 2 changes?' })
	await expect(discard).toContainText('Access and features, Limits and sharing')
	await discard.getByRole('button', { name: 'Cancel' }).click()
	await expect(limit).toHaveValue('9999')
	await bar.getByRole('button', { name: 'Discard' }).click()
	await discard.getByRole('button', { name: 'Discard' }).click()
	await expect(limit).toBeFocused()
	await sections.selectOption('general')
	await expect(bar).toHaveCount(0)
	await expect(annotations).toBeEnabled()
	await expect(annotations).toBeChecked()
	await page.reload()
	await expect(comments).toBeVisible()
})

test('individual downloads leave feedback selection available without a ZIP action', async ({ page, request }) => {
	const { folderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
	const created = await request.post(`${galleries}?format=json`, {
		headers, data: { folderId, title: 'E2E individual delivery', settings: { mode: 'collaboration', publicLocale: 'en', review: { selections: true } } },
	})
	expect(created.status()).toBe(201)
	const { id } = await created.json()
	try {
		const published = await request.post(`${galleries}/${id}/publish?format=json`, { headers, data: { downloadScope: 'individual' } })
		expect(published.ok()).toBe(true)
		await page.goto(`/s/${(await published.json()).gallery.shareToken}`)
		await page.getByRole('button', { name: 'Choose photos' }).first().click()
		await page.getByRole('checkbox', { name: /^Choose / }).first().click()
		await expect(page.getByRole('button', { name: 'Send selection' })).toBeVisible()
		await expect(page.getByRole('button', { name: /^Download/ })).toHaveCount(0)
		await page.getByRole('button', { name: 'More options' }).click()
		await page.locator('.gallery-action-sheet').getByRole('button', { name: 'Download', exact: true }).click()
		await expect(page.getByText('Open a photo to download it')).toBeVisible()
		await expect(page.getByRole('button', { name: /Download 1 selected photo|Download entire gallery/ })).toHaveCount(0)
	} finally { await request.delete(`${galleries}/${id}?format=json`, { headers }) }
})

test('first publication keeps protection while changing download access', async ({ page, request }) => {
	const { folderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
	const created = await request.post(`${galleries}?format=json`, { headers, data: { folderId, title: 'E2E protected publication' } })
	expect(created.status()).toBe(201)
	const { id } = await created.json()
	try {
		await login(page)
		await page.goto(`/apps/proofing_gallery/#gallery/${id}/overview`)
		await page.getByRole('button', { name: 'Publish gallery', exact: true }).click()
		const dialog = page.locator('.sharing-dialog')
		const expires = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)
		const password = 'Test-' + Date.now() + '!a'
		await dialog.locator('[name=password]').fill(password)
		await dialog.locator('[name=expiresAt]').fill(expires)
		await dialog.locator('[name=downloadScope]').selectOption('individual')
		await expect(dialog.locator('[name=password]')).toHaveValue(password)
		await expect(dialog.locator('[name=expiresAt]')).toHaveValue(expires)
		const response = page.waitForResponse(r => r.url().includes(`/galleries/${id}/publish`))
		await dialog.getByRole('button', { name: 'Publish gallery' }).click()
		const result = await response
		expect(result.ok()).toBe(true)
		expect((await result.json()).gallery.settings.delivery.downloadScope).toBe('individual')
	} finally { await request.delete(`${galleries}/${id}?format=json`, { headers }) }
})

for (const width of [390, 1440]) {
	test(`administrator restores valid transcode limits at ${width}px`, async ({ page }) => {
		await login(page)
		await page.setViewportSize({ width, height: 844 })
		await page.goto('/settings/admin/proofing_gallery')
		const app = page.locator('#proofing-gallery-admin')
		await expect(app.locator('.admin-settings__save-model')).toBeVisible()
		for (const key of ['downloads', 'guestUploads']) await expect(app.locator(`[data-setting="${key}"]`)).toHaveAccessibleName(/Turn off and save/)
		const hasArrow = (el: Element) => getComputedStyle(el).appearance !== 'none' || getComputedStyle(el).backgroundImage !== 'none'
		if (width === 390) expect(await app.locator('.admin-settings__nav select').evaluate(hasArrow)).toBe(true)
		const section = async (value: string) => {
			await page.evaluate(id => { location.hash = 'proofing-gallery/' + id }, value)
		}
		await section('security')
		await expect(app.locator('fieldset.admin-limits legend')).toHaveText(['Delivery', 'Uploads and sessions', 'Retention'])
		const sessions = app.locator('[data-setting="maxGuestSessionsPerGallery"]')
		await sessions.fill('9998')
		await section('media')
		const toggle = app.getByRole('switch', { name: /FFmpeg transcoding/ })
		const input = app.locator('[data-setting="media.transcodeConcurrency"]')
		if (!await toggle.isChecked()) await app.getByText('FFmpeg transcoding', { exact: true }).click()
		expect(await app.locator('[data-setting="media.transcodePreset"]').evaluate(hasArrow)).toBe(true)
		await input.fill('3')
		await input.fill('5')
		const bar = app.locator('.settings-save-bar')
		await expect(bar.getByRole('button', { name: 'Review errors' })).toBeVisible()
		await app.getByText('FFmpeg transcoding', { exact: true }).click()
		await expect(app.getByText('Parallel transcodes restored to the last valid value (3).')).toBeVisible()
		await expect(bar.getByRole('button', { name: 'Save changes' })).toBeEnabled()
		await app.getByText('FFmpeg transcoding', { exact: true }).click()
		await expect(input).toHaveValue('3')
		await section('security')
		await expect(sessions).toHaveValue('9998')
		await sessions.fill('9997')
		await bar.getByRole('button', { name: 'Discard' }).click()
		await page.getByRole('dialog').getByRole('button', { name: 'Discard' }).click()
		await expect(sessions).toBeFocused()
	})

	test(`gallery download can be checked again at ${width}px`, async ({ page }) => {
		const { token } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
		await page.setViewportSize({ width, height: 844 })
		await page.goto(`/s/${token}`)
		await openDownloads(page, width)
		const all = page.getByRole('button', { name: /Download entire gallery/ })
		await expect(all).toBeVisible()
		let checks = 0
		await page.route('**/download/gallery/status*', route => ++checks === 1 ? route.abort() : route.fulfill({ json: { available: false, reason: 'too_large' } }))
		await all.click()
		await page.getByRole('button', { name: 'Check again' }).click()
		await page.getByRole('button', { name: 'Choose fewer photos' }).click()
		await expect(page.locator('.selection-bar__primary')).toHaveText('Download')
		expect(checks).toBe(2)
	})
}
