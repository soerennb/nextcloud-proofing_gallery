import { readFile } from 'node:fs/promises'
import type { APIRequestContext, APIResponse, Page } from '@playwright/test'
import { expect, request as requests, test } from '@playwright/test'
import type { Gallery, GalleryPublicLink, GalleryPurpose } from '../../src/types.ts'

async function openLinkSettings(page: Page): Promise<void> {
	const details = page.locator('.link-editor__advanced')
	if (!await details.evaluate(element => (element as HTMLDetailsElement).open)) await details.locator('summary').click()
}

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
const settingsApi = '/ocs/v2.php/apps/proofing_gallery/api/v1/admin/settings?format=json'

async function checked<T>(response: APIResponse, status = 200): Promise<T> {
	expect(response.status(), await response.text()).toBe(status)
	return response.json() as Promise<T>
}
async function create(request: APIRequestContext, purpose: GalleryPurpose): Promise<Gallery> {
	const { folderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
	return checked<Gallery>(await request.post('/ocs/v2.php/apps/proofing_gallery/api/v1/projects?format=json', {
		headers, data: { title: `Feedback ${purpose} ${Date.now()}`, purpose, sourceMode: 'existing', folderId, settings: { publicLocale: 'en' } },
	}), 201)
}
async function gallery(request: APIRequestContext, id: number): Promise<Gallery> {
	return checked<Gallery>(await request.get(`${api}/${id}?format=json`, { headers }))
}
async function update(request: APIRequestContext, id: number, settings: Record<string, unknown>): Promise<Gallery> {
	const current = await gallery(request, id)
	return checked<Gallery>(await request.put(`${api}/${id}?format=json`, { headers, data: { settings, expectedRevision: current.revision } }))
}
async function links(request: APIRequestContext, id: number): Promise<GalleryPublicLink[]> {
	return (await checked<{ items: GalleryPublicLink[] }>(await request.get(`${api}/${id}/public-links?format=json`, { headers }))).items
}
async function cleanup(request: APIRequestContext, id: number) {
	await request.delete(`${api}/${id}/publish?format=json`, { headers })
	expect((await request.delete(`${api}/${id}?format=json`, { headers })).ok()).toBe(true)
}
async function login(page: Page) {
	await page.goto('/apps/proofing_gallery/')
	await page.getByRole('textbox', { name: /Account name/ }).fill('admin')
	await page.getByRole('textbox', { name: 'Password' }).fill('admin')
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await expect(page.getByRole('heading', { name: 'Galleries', level: 1 })).toBeVisible()
}

test('guided project creation retains purpose, design and explicit feedback settings', async ({ request }) => {
	for (const [purpose, mode, scope, uploads] of [
		['proofing', 'collaboration', 'none', false], ['selection', 'collaboration', 'none', false],
		['delivery', 'presentation', 'all', false], ['uploads', 'presentation', 'none', true], ['showcase', 'presentation', 'none', false],
	] as const) {
		const created = await create(request, purpose)
		try {
			expect(created.settings).toMatchObject({ mode, delivery: { downloadScope: scope, guestUploads: uploads } })
			if (purpose === 'proofing') expect(created.settings.review).toMatchObject({ ratings: true, pick: true })
			expect(typeof created.availableCapabilities.guestRatings.allowed).toBe('boolean')
		} finally { await cleanup(request, created.id) }
	}
})

test('primary inheritance, independent rights, mode restrictions and filename exports remain consistent', async ({ request, baseURL }) => {
	test.setTimeout(120_000)
	const original = await checked<{ instanceSettings: Record<string, unknown> }>(await request.get(settingsApi, { headers }))
	delete original.instanceSettings.schemaVersion
	const guests = await requests.newContext({ baseURL })
	let id: number | null = null
	try {
		await checked(await request.put(settingsApi, { headers, data: { instanceSettings: { features: { guestRatings: true, selections: true, comments: true, annotations: true, likes: true, colors: true } } } }))
		const created = await create(request, 'proofing'); id = created.id
		await checked(await request.post(`${api}/${id}/publish?format=json`, { headers, data: { allowDownloads: true } }))
		let primary = (await links(request, id)).find(link => link.primary)!
		expect(primary.feedbackPolicyMode).toBe('inherit')
		const token = new URL(primary.url).pathname.split('/').at(-1)!
		const endpoint = `/index.php/apps/proofing_gallery/public/${token}`
		const media = await checked<{ items: Array<{ id: number; name: string }> }>(await guests.get(`${endpoint}/gallery`))
		const fileId = media.items.find(file => file.name === 'proof.png')!.id
		const session = await checked<{ nonce: string }>(await guests.post(`${endpoint}/session`, { data: { displayName: 'Feedback reviewer' } }), 201)
		const mutationHeaders = { 'X-Proofing-Nonce': session.nonce }
		const ratingUrl = `${endpoint}/collaboration/media/${fileId}/rating`
		await checked(await guests.put(ratingUrl, { headers: mutationHeaders, data: { rating: 4, pick: 'reject' } }))
		const selection = await checked<{ id: string }>(await guests.post(`${endpoint}/collaboration/selections`, { headers: mutationHeaders, data: { name: 'Export sentinel', fileIds: [fileId] } }), 201)
		await update(request, id, { review: { ratings: false } })
		primary = (await links(request, id)).find(link => link.primary)!
		expect(primary.policy).toMatchObject({ ratings: false, pick: true })
		await checked(await guests.put(ratingUrl, { headers: mutationHeaders, data: { rating: 1, pick: 'pick' } }))
		expect((await checked<{ ratings: Array<{ rating: number; pick: string }> }>(await guests.get(`${endpoint}/collaboration?fileIds=${fileId}`))).ratings[0]).toMatchObject({ rating: 4, pick: 'pick' })
		// An older client changes feedback without sending the new mode.
		await checked(await request.put(`${api}/${id}/public-links/${primary.id}?format=json`, { headers, data: { name: primary.name, policy: { ...primary.policy, pick: false } } }))
		await update(request, id, { review: { ratings: true, pick: true } })
		primary = (await links(request, id)).find(link => link.primary)!
		expect(primary).toMatchObject({ feedbackPolicyMode: 'custom', policy: { ratings: false, pick: false } })
		expect((await guests.put(ratingUrl, { headers: mutationHeaders, data: { rating: 5, pick: 'reject' } })).status()).toBe(403)
		await checked(await request.put(`${api}/${id}/public-links/${primary.id}?format=json`, { headers, data: { name: primary.name, policy: primary.policy, feedbackPolicyMode: 'inherit' } }))
		primary = (await links(request, id)).find(link => link.primary)!
		await checked(await request.put(`${api}/${id}/public-links/${primary.id}?format=json`, { headers, data: { name: 'Renamed', policy: primary.policy } }))
		expect((await links(request, id)).find(link => link.primary)!.feedbackPolicyMode).toBe('inherit')
		await update(request, id, { mode: 'presentation' })
		expect((await guests.put(ratingUrl, { headers: mutationHeaders, data: { rating: 5 } })).status()).toBe(403)
		const presentation = await checked<{ gallery: { settings: Gallery['settings'] } }>(await guests.get(`${endpoint}/gallery`))
		expect(presentation.gallery.settings.review).toMatchObject({ ratings: false, pick: false, comments: false })
		await update(request, id, { mode: 'collaboration' })
		await checked(await request.put(settingsApi, { headers, data: { instanceSettings: { features: { guestRatings: false } } } }))
		const exportResponse = await guests.get(`${endpoint}/collaboration/selections/${selection.id}/export?format=csv&fields=filename,rating,pick`)
		expect(exportResponse.status(), await exportResponse.text()).toBe(200)
		expect(await exportResponse.text()).toContain('proof.png')
		expect((await exportResponse.text()).split('\r\n')[0]).toBe('\uFEFF"filename"')
		expect((await guests.put(ratingUrl, { headers: mutationHeaders, data: { rating: 5 } })).status()).toBe(403)
		const replacement = await checked<GalleryPublicLink>(await request.post(`${api}/${id}/public-links?format=json`, { headers, data: { name: 'Replacement primary', policy: primary.policy } }), 201)
		await checked(await request.post(`${api}/${id}/public-links/${replacement.id}/primary?format=json`, { headers }))
		const switched = await links(request, id)
		expect(switched.find(link => link.id === primary.id)!.feedbackPolicyMode).toBe('custom')
		expect(switched.find(link => link.id === replacement.id)!.feedbackPolicyMode).toBe('custom')
	} finally {
		await guests.dispose()
		if (id !== null) await cleanup(request, id)
		await checked(await request.put(settingsApi, { headers, data: { instanceSettings: original.instanceSettings } }))
	}
})

const width = 390
test(`owners understand and configure feedback restrictions at ${width}px`, async ({ browser, request, baseURL }, testInfo) => {
	test.setTimeout(120_000)
	const original = await checked<{ instanceSettings: Record<string, unknown> }>(await request.get(settingsApi, { headers }))
	delete original.instanceSettings.schemaVersion
	const context = await browser.newContext({ baseURL, viewport: { width, height: 1000 } })
	let id: number | null = null
	try {
		await checked(await request.put(settingsApi, { headers, data: { instanceSettings: { features: { guestRatings: false, comments: false } } } }))
		const created = await create(request, 'proofing'); id = created.id
		await checked(await request.post(`${api}/${id}/publish?format=json`, { headers }))
		const page = await context.newPage(); await login(page)
		await page.goto(`/apps/proofing_gallery/#gallery/${id}/settings/feedback`)
		await expect(page.getByRole('heading', { name: 'Feedback rules', exact: true })).toBeVisible()
		const ratings = page.getByRole('switch', { name: 'Star ratings', exact: true })
		const picks = page.getByRole('switch', { name: 'Pick or reject', exact: true })
		await expect(ratings).toHaveCount(0); await expect(picks).toHaveCount(0)
		const restriction = page.getByText(/^Turned off for this Nextcloud by your administrator: .*Star ratings, Pick or reject\.$/)
		await expect(restriction).toBeVisible()
		await restriction.scrollIntoViewIfNeeded()
		await page.screenshot({ path: testInfo.outputPath('feedback-admin-restriction.png'), fullPage: true })
		await checked(await request.put(settingsApi, { headers, data: { instanceSettings: { features: { guestRatings: true, comments: true } } } }))
		await page.reload()
		await expect(ratings).toBeEnabled()
		await expect(page.locator('.feedback-rules [name^=colorLabel]')).toHaveCount(0)
		await expect(page.getByText('Clients can rate each photo from one to five stars.')).toBeVisible()
		await expect(page.getByText('Clients can mark each photo to keep or set aside while sorting.')).toBeVisible()
		await page.locator('.feedback-permission-fields').first().screenshot({ path: testInfo.outputPath('switches.png') })
		const saved = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().includes(`/galleries/${id}`))
		await page.getByText('Star ratings', { exact: true }).click()
		await expect(ratings).not.toBeChecked(); expect((await saved).status()).toBe(200)
		await page.goto(`/apps/proofing_gallery/#gallery/${id}/share`)
		await page.locator('.link-cards article').first().getByRole('button', { name: 'Edit', exact: true }).click()
		await openLinkSettings(page)
		const mode = page.getByRole('combobox', { name: 'Feedback permissions', exact: true })
		await expect(mode).toHaveValue('inherit')
		await expect(page.getByRole('switch', { name: 'Star ratings', exact: true })).toBeDisabled()
		await mode.selectOption('custom')
		const linkRating = page.getByRole('switch', { name: 'Star ratings', exact: true })
		await expect(linkRating).toBeEnabled(); await page.getByText('Star ratings', { exact: true }).click()
		await expect(linkRating).toBeChecked()
		await expect(page.getByText(/Disabled in the gallery\. Enable this feature/).first()).toBeVisible()
		await page.getByRole('button', { name: 'Save link', exact: true }).click()
		await expect(page.locator('.link-editor')).toBeHidden()
		expect((await links(request, id)).find(link => link.primary)!).toMatchObject({ feedbackPolicyMode: 'custom', policy: { ratings: true } })
		await page.locator('.link-cards article').first().getByRole('button', { name: 'Edit', exact: true }).click()
		await openLinkSettings(page)
		await mode.selectOption('inherit')
		await page.getByRole('button', { name: 'Save link', exact: true }).click()
		await expect(page.locator('.link-editor')).toBeHidden()
		await checked(await request.post(`${api}/${id}/public-links?format=json`, { headers, data: { name: 'Replacement primary', policy: { view: true } } }), 201)
		await page.reload()
		await page.getByRole('button', { name: 'More actions for Replacement primary', exact: true }).click()
		await page.getByRole('menuitem', { name: 'Make primary link', exact: true }).click()
		const formerPrimary = page.locator('.link-cards article').filter({ has: page.getByRole('heading', { name: 'Primary link', exact: true }) })
		await expect(formerPrimary.getByText(/Own settings for feedback/)).toBeVisible()
		await formerPrimary.getByRole('button', { name: 'Edit', exact: true }).click()
		await openLinkSettings(page)
		await expect(mode).toHaveCount(0)
		await expect(page.getByRole('switch', { name: 'Star ratings', exact: true })).toBeEnabled()
		await page.getByRole('button', { name: 'Save link', exact: true }).click()
		await expect(page.locator('.link-editor')).toBeHidden()
		expect(await page.locator('.settings-page').evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
	} finally {
		await context.close()
		if (id !== null) await cleanup(request, id)
		await checked(await request.put(settingsApi, { headers, data: { instanceSettings: original.instanceSettings } }))
	}
})

test('owners preview draft watermarks on a gallery photo without changing the cover', async ({ request, page }, testInfo) => {
	test.setTimeout(90_000)
	const { id } = await create(request, 'proofing')
	const file = `Sample-${id}.jpg`
	const dav = `/remote.php/dav/files/admin/ProofingGalleryE2E/${file}`
	try {
		expect((await request.put(dav, { headers, data: await readFile('tests/e2e/fixtures/kiosk.jpg') })).ok()).toBe(true)
		await login(page)
		await page.goto(`/apps/proofing_gallery/#gallery/${id}/share`)
		const text = page.locator('[name=watermarkText]')
		const preview = page.locator('.watermark-preview img')
		await expect(text).toBeVisible()
		await expect(preview).toHaveCount(0)
		await text.fill('PROOF')
		await page.getByRole('button', { name: 'Choose preview photo' }).click()
		const choice = page.locator('.artwork-picker__grid button').filter({ hasText: file })
		const photoId = (await choice.locator('img').getAttribute('src'))?.match(/\/media\/\d+\/(\d+)\//)?.[1]
		expect(photoId).toBeTruthy()
		await choice.click()
		await expect(preview).toHaveAttribute('src', new RegExp(`/media/${id}/${photoId}/design-preview`))
		await expect(page.getByText('This photo is only used for the preview.')).toBeVisible()
		await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(1)
		const tiled = await preview.screenshot()
		await page.locator('[name=watermarkTextPosition]').selectOption('center')
		await expect(preview).toHaveAttribute('src', /center/)
		await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(1)
		expect((await preview.screenshot()).equals(tiled)).toBe(false)
		for (const width of [1280, 390]) {
			await page.setViewportSize({ width, height: 900 })
			const panel = page.locator('.watermark-settings')
			await panel.screenshot({ path: testInfo.outputPath(`watermark-${width}.png`) })
			expect(await panel.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
		}
		await text.fill('')
		await expect(preview).toHaveCount(0)
		expect((await gallery(request, id)).settings.presentation.coverFileId).toBeNull()
	} finally {
		await cleanup(request, id)
		await request.delete(dav, { headers })
	}
})

test('guest session limits reject new sessions but preserve existing guests', async ({ request, baseURL }) => {
	const { policies } = await checked<{ policies: Record<string, number> }>(await request.get(settingsApi, { headers }))
	const set = (maxGuestSessionsPerGallery: number) => request.put(settingsApi, { headers, data: { policies: { maxGuestSessionsPerGallery } } })
	const { id } = await create(request, 'proofing')
	const guest = await requests.newContext({ baseURL })
	const next = await requests.newContext({ baseURL })
	try {
		const { gallery } = await checked<{ gallery: Gallery }>(await request.post(`${api}/${id}/publish?format=json`, { headers }))
		const session = `/apps/proofing_gallery/public/${gallery.shareToken}/session`
		for (const bad of [0, 100001]) expect((await set(bad)).status()).toBe(422)
		await checked(await set(1))
		const clients = [guest, next]
		const responses = await Promise.all(clients.map((client, index) => client.post(session, { data: { displayName: `Guest ${index}` } })))
		expect(responses.map(r => r.status()).sort()).toEqual([201, 422])
		const admitted = responses.findIndex(r => r.status() === 201)
		const first = await checked<{ guest: { id: string } }>(responses[admitted], 201)
		expect(await checked(responses[1 - admitted], 422)).toMatchObject({ code: 'guest_session_limit' })
		await checked(await set(2))
		await checked(await clients[1 - admitted].post(session, { data: { displayName: 'Retry' } }), 201)
		await checked(await set(1))
		expect(await checked(await clients[admitted].get(session))).toMatchObject({ guest: { id: first.guest.id } })
	} finally {
		await checked(await set(policies.maxGuestSessionsPerGallery))
		await Promise.all([guest.dispose(), next.dispose(), cleanup(request, id)])
	}
})
