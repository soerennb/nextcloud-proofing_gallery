import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1'

async function open(page: Page, path: string): Promise<void> {
	await page.goto(path)
	await page.getByRole('textbox', { name: /Account name/ }).fill('admin')
	await page.getByRole('textbox', { name: 'Password' }).fill('admin')
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await expect(page.getByRole('heading', { level: 2, name: 'Proofing Gallery' })).toBeVisible()
}

async function save(page: Page, path: string): Promise<void> {
	const response = page.waitForResponse(candidate => candidate.request().method() === 'PUT' && candidate.url().includes(path))
	await page.getByRole('button', { name: 'Save changes' }).click()
	const saved = await response
	expect(saved.status(), await saved.text()).toBe(200)
	await expect(page.getByText('Settings saved.', { exact: true })).toBeVisible()
	await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0)
}

test('administrators can save the settings form', async ({ page, request }) => {
	const { instanceSettings } = await (await request.get(`${api}/admin/settings?format=json`, { headers })).json()
	try {
		await open(page, '/settings/admin/proofing_gallery')
		await page.getByRole('button', { name: /^Media/ }).click()
		await page.getByLabel('Encoding preset').selectOption('slow')
		await save(page, '/admin/settings')
		await page.reload()
		await expect(page.getByLabel('Encoding preset')).toHaveValue('slow')
	} finally {
		expect((await request.put(`${api}/admin/settings?format=json`, { headers, data: { instanceSettings } })).status()).toBe(200)
	}
})

test('photographers can save and discard personal settings', async ({ page, request }) => {
	const { preferences } = await (await request.get(`${api}/user/preferences?format=json`, { headers })).json()
	try {
		await open(page, '/settings/user/proofing_gallery')
		const language = page.getByLabel('Client language')
		await language.selectOption('de')
		await save(page, '/user/preferences')
		await language.selectOption('en')
		await page.getByRole('button', { name: 'Discard' }).click()
		await expect(language).toHaveValue('de')
		await page.reload()
		await expect(language).toHaveValue('de')
	} finally {
		expect((await request.put(`${api}/user/preferences?format=json`, { headers, data: { preferences } })).status()).toBe(200)
	}
})

test('personal settings stay savable after the default folder and preset were deleted', async ({ page, request }) => {
	const { preferences } = await (await request.get(`${api}/user/preferences?format=json`, { headers })).json()
	const folder = `/remote.php/dav/files/admin/ProofingGalleryE2EDefault-${Date.now()}`
	const put = (patch: Record<string, unknown>) => request.put(`${api}/user/preferences?format=json`, { headers, data: { preferences: patch } })
	expect((await request.fetch(folder, { method: 'MKCOL', headers })).status()).toBe(201)
	const properties = await request.fetch(folder, { method: 'PROPFIND', headers: { ...headers, Depth: '0', 'Content-Type': 'application/xml' }, data: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
	const parentFolder = { id: Number((await properties.text()).match(/<oc:fileid>(\d+)</)![1]), name: 'Default' }
	const created = await request.post(`${api}/presets?format=json`, { headers, data: { name: `Default ${Date.now()}`, settings: {} } })
	const { id: designPresetId } = await created.json() as { id: number }
	try {
		expect((await put({ parentFolder, designPresetId })).status()).toBe(200)
		await open(page, '/settings/user/proofing_gallery')
		await expect(page.getByText('Default', { exact: true })).toBeVisible()

		// The form is already open when both disappear.
		expect((await request.delete(folder, { headers })).status()).toBe(204)
		expect((await request.delete(`${api}/presets/${designPresetId}?format=json`, { headers })).status()).toBe(204)
		await page.getByLabel('Client language').selectOption('de')
		await save(page, '/user/preferences')
		await page.reload()
		await expect(page.getByText('No folder selected')).toBeVisible()
		const current = await (await request.get(`${api}/user/preferences?format=json`, { headers })).json()
		expect(current.preferences).toMatchObject({ publicLocale: 'de', parentFolder: null, designPresetId: null })

		expect((await put({ parentFolder })).status()).toBe(422)
		const missingPreset = await put({ designPresetId })
		expect(missingPreset.status()).toBe(422)
		expect(await missingPreset.json()).toEqual({ message: 'Design preset was not found' })
	} finally {
		expect((await put(preferences)).status()).toBe(200)
	}
})
