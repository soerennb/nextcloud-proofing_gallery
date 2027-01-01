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
		await expect(page.getByText('Not sent yet')).toBeVisible()
		await page.getByRole('button', { name: 'Review selection' }).click()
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

test('review drafts need explicit submission and preserve a late result across deadline changes', async ({ browser, request }) => {
	test.setTimeout(120_000)
	const { folderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
	const created = await request.post(`${api}?format=json`, {
		headers, data: { folderId, title: 'E2E review deadline', settings: { mode: 'collaboration', publicLocale: 'en', review: { selections: true, selectionDueDate: '2000-01-01' } } },
	})
	expect(created.ok(), await created.text()).toBe(true)
	const { id } = await created.json()
	const gallery = `${api}/${id}`
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Pacific/Honolulu' })
	try {
		const published = await request.post(`${gallery}/publish?format=json`, { headers, data: {} })
		const token = (await published.json()).gallery.shareToken
		const link = (await request.get(`${gallery}/public-links?format=json`, { headers }).then(r => r.json())).items[0]
		const linkUrl = `${gallery}/public-links/${link.id}`
		const configure = async (reviewDueDate: string | null) => {
			const result = await request.put(`${linkUrl}?format=json`, {
				headers, data: { name: link.name, policy: link.policy, reviewEnabled: true, reviewDueDate, reviewSelectionMinimum: 1, reviewSelectionMaximum: 1 },
			})
			expect(result.ok(), await result.text()).toBe(true)
		}
		await configure(null)
		const details = () => request.get(`${gallery}?format=json`, { headers }).then(r => r.json())
		const changeDeadline = async (selectionDueDate: string | null) => {
			const result = await request.put(`${gallery}?format=json`, { headers, data: {
				expectedRevision: (await details()).revision, settings: { mode: 'collaboration', review: { selections: true, selectionDueDate } },
			} })
			expect(result.ok(), await result.text()).toBe(true)
		}
		const checkDeadline = async (dueDate: string | null, overdue: boolean) => {
			const reviews = await request.get(`${gallery}/reviews?format=json`, { headers }).then(r => r.json())
			expect(reviews.items[0]).toMatchObject({ dueDate, current: { dueDate } })
			expect((await details()).attention.overdueReviews).toBe(Number(overdue))
			const list = await request.get(`${api.replace('/v1/', '/v2/')}?format=json&status=attention&search=E2E%20review%20deadline`, { headers }).then(r => r.json())
			expect(list.items.some((item: { id: number }) => item.id === id)).toBe(overdue)
		}
		await checkDeadline('2000-01-01', true)
		await changeDeadline('2099-12-31')
		await checkDeadline('2099-12-31', false)
		await changeDeadline(null)
		await checkDeadline(null, false)
		await configure('2099-01-01')
		await changeDeadline('2000-01-01')
		await checkDeadline('2099-01-01', false)
		await configure(null)
		const rollout = await request.post(`${api.replace('/galleries', '/admin/settings/apply')}?format=json`, { headers, data: {
			galleryIds: [id], categories: ['review'], expectedRevisions: { [id]: (await details()).revision },
		} })
		expect((await rollout.json()).applied).toHaveLength(1)
		await checkDeadline(null, false)
		await changeDeadline('2000-01-01')
		const page = await context.newPage()
		await page.goto(`/s/${token}`)
		const bar = page.locator('#public-selection-bar')
		await expect(bar).toContainText('was due')
		await bar.getByRole('button', { name: 'Choose photos' }).click()
		await page.getByRole('checkbox', { name: /^Choose / }).first().click()
		await bar.getByRole('button', { name: 'Send selection' }).click()
		const sheet = page.locator('ion-modal.show-modal')
		await sheet.getByRole('textbox', { name: 'Your name' }).fill('Review guest')
		await sheet.getByRole('button', { name: 'Save draft' }).click()
		await expect(bar).toContainText('1 photo saved')
		await expect(bar).toContainText('Not sent yet')
		await expect(page.getByRole('dialog', { name: 'Thank you for your selection' })).toHaveCount(0)
		await expect(bar).not.toContainText('Sent on')
		await bar.getByRole('button', { name: 'Send', exact: true }).click()
		await sheet.getByRole('button', { name: 'Send 1 photo' }).click()
		const thanks = page.getByRole('dialog', { name: 'Thank you for your selection' })
		await expect(thanks).toBeVisible()
		await expect(page.getByText('1 photo sent', { exact: true })).toBeVisible()
		await page.getByRole('button', { name: 'Back to the gallery' }).click()
		await expect(bar).toContainText('Submitted late')
		await changeDeadline('2099-12-31')
		await page.reload()
		await expect(bar).toContainText('Submitted late')
		await expect(bar.getByRole('button', { name: 'Send another selection' })).toHaveCount(0)
		const overview = await request.get(`${gallery}/reviews?format=json`, { headers }).then(r => r.json())
		expect(overview.items[0].current).toMatchObject({ status: 'submitted', submittedLate: true })
		const changed = await request.post(`${linkUrl}/review/request-changes?format=json`, { headers })
		expect((await changed.json()).items[0].current).toMatchObject({ status: 'changes_requested', submittedLate: false })
		await page.setViewportSize({ width: 1280, height: 860 })
		await page.reload()
		await expect(bar).toContainText('asked for changes')
		// The returned selection is continued, not started over.
		await bar.getByRole('button', { name: 'Change selection' }).click()
		await expect(bar).toContainText('1 selected')
		await bar.getByRole('button', { name: 'Send selection' }).click()
		await sheet.getByRole('button', { name: 'Send 1 photo' }).click()
		await page.getByRole('button', { name: 'Back to the gallery' }).click()
		await expect(bar).toContainText('Sent on')
		await expect(bar).not.toContainText('Submitted late')
		const stranger = await browser.newContext()
		try {
			const other = await stranger.newPage()
			await other.goto(`/s/${token}`)
			await expect(other.locator('#public-selection-bar')).toContainText('A selection was sent on')
			await expect(other.locator('#public-selection-bar')).not.toContainText('thank you')
		} finally { await stranger.close() }
		const approved = await request.post(`${linkUrl}/review/approve?format=json`, { headers })
		expect((await approved.json()).items[0].current).toMatchObject({ status: 'approved', submittedLate: false })
	} finally {
		await context.close()
		await request.delete(`${gallery}?format=json`, { headers })
	}
})

test('ratings stay separate from the shared selection and failed comments can be sent again', async ({ page, request }) => {
	const settingsApi = '/ocs/v2.php/apps/proofing_gallery/api/v1/admin/settings?format=json'
	const ratingsBefore = (await request.get(settingsApi, { headers }).then(r => r.json())).instanceSettings.features.guestRatings
	await request.put(settingsApi, { headers, data: { instanceSettings: { features: { guestRatings: true } } } })
	const { folderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
	const created = await request.post(`${api}?format=json`, {
		headers, data: { folderId, title: 'E2E feedback choices', settings: {
			mode: 'collaboration', publicLocale: 'en', review: { comments: true, selections: true, pick: true, ratings: true },
		} },
	})
	expect(created.status()).toBe(201)
	const { id } = await created.json()
	try {
		const published = await request.post(`${api}/${id}/publish?format=json`, { headers, data: { downloadScope: 'all' } })
		const { gallery } = await published.json()
		await page.emulateMedia({ reducedMotion: 'reduce' })
		await page.setViewportSize({ width: 1440, height: 900 })
		await page.goto(`/s/${gallery.shareToken}`)
		const download = page.getByRole('button', { name: 'Download', exact: true })
		await expect(download).toBeVisible()
		await expect(page.getByRole('button', { name: 'Your feedback' })).toBeVisible()
		// Phones keep the gallery title readable: Download moves into More options beside Feedback.
		await page.setViewportSize({ width: 390, height: 844 })
		await expect(download).toBeHidden()
		const photo = page.locator('.media-tile__open[data-media-name="proof.png"]')
		await expect(page.locator('.media-tile').filter({ has: photo })).toHaveCSS('animation-name', 'none')
		await photo.click()
		const dialog = page.getByRole('dialog').first()
		await expect(dialog.getByRole('button', { name: 'Choose', exact: true })).toBeVisible()
		await expect(dialog.getByRole('button', { name: 'Set aside' })).toHaveCount(0)
		await dialog.getByRole('button', { name: /^Feedback/ }).click()
		const sheet = page.locator('ion-modal.lightbox-feedback-sheet')
		await expect(sheet.getByRole('button', { name: 'Keep', exact: true })).toBeVisible()
		await expect(sheet.getByRole('button', { name: 'Set aside' })).toBeVisible()
		await expect(sheet).toContainText('Your selection stays unchanged.')
		await expect(sheet).toContainText('Keep and Set aside give the studio feedback.')
		await expect(sheet).toContainText('Use × to clear them.')
		const input = sheet.getByRole('textbox', { name: 'Comment' })
		const send = sheet.getByRole('button', { name: 'Send comment' })
		await input.fill('Please keep the crop')
		await page.route('**/collaboration/media/*/comments', route => route.abort(), { times: 1 })
		await send.click()
		await page.getByRole('textbox', { name: 'Your name' }).fill('E2E guest')
		await page.getByRole('button', { name: 'Continue', exact: true }).click()
		await expect(sheet.getByRole('alert')).toContainText('Could not send the comment.')
		await expect(input).toHaveValue('Please keep the crop')
		await send.click()
		await expect(sheet.locator('.comment-list')).toContainText('Please keep the crop')
		for (const width of [390, 1440]) {
			await page.setViewportSize({ width, height: 844 })
			const stars = sheet.getByRole('button', { name: '4 stars' })
			const clear = sheet.getByRole('button', { name: 'Clear star rating' })
			for (const button of [stars, stars, clear]) {
				const saved = page.waitForResponse(r => r.url().endsWith('/rating') && r.request().method() === 'PUT')
				await button.click()
				expect((await saved).ok()).toBe(true)
				// Clearing is an action, not a rating of its own, so it never lights up.
				if (button === clear) await expect(stars).toHaveAttribute('aria-pressed', 'false')
				else await expect(button).toHaveAttribute('aria-pressed', 'true')
			}
		}
		await expect(input).toHaveValue('')
	} finally {
		await request.delete(`${api}/${id}?format=json`, { headers })
		await request.put(settingsApi, { headers, data: { instanceSettings: { features: { guestRatings: ratingsBefore } } } })
	}
})
