import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true', 'Content-Type': 'application/json' }
const preferencesPath = '/ocs/v2.php/apps/proofing_gallery/api/v1/user/preferences?format=json'

test('release highlights appear once after an update and can be switched off', async ({ browser, request, baseURL }) => {
	// A timeout would skip the reset below and leave the dialog covering later tests.
	test.setTimeout(120_000)
	const appVersion = (JSON.parse(await readFile('package.json', 'utf8')) as { version: string }).version
	const [major, minor] = appVersion.split('.').map(Number)
	const releaseLine = `${major}.${minor}`
	// The first highlights ship with 0.14; on older builds the Studio only records the version.
	const hasHighlights = major > 0 || minor >= 14
	const preferences = `${baseURL}${preferencesPath}`
	const stored = async () => (await (await request.get(preferences, { headers })).json()).preferences.releaseHighlights as { enabled: boolean; seenVersion: string | null }
	expect((await request.put(preferences, { headers, data: { preferences: { releaseHighlights: { enabled: true, seenVersion: '0.1' } } } })).ok()).toBe(true)
	try {
		for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
			const context = await browser.newContext({ viewport })
			const page = await context.newPage()
			await page.goto(`${baseURL}/apps/proofing_gallery/`)
			await page.getByRole('textbox', { name: /Account name/ }).fill('admin')
			await page.getByRole('textbox', { name: 'Password' }).fill('admin')
			await page.getByRole('button', { name: 'Log in', exact: true }).click()
			await expect(page.getByRole('heading', { name: 'Galleries', level: 1 })).toBeVisible()
			const dialog = page.getByRole('dialog', { name: /^New in Proofing Gallery/ })
			if (!hasHighlights) {
				await expect.poll(async () => (await stored()).seenVersion).toBe(releaseLine)
				await expect(dialog).toHaveCount(0)
				await context.close()
				return
			}
			await expect(dialog).toBeVisible()
			// Unit tests hold every release to three to five highlights.
			await expect(dialog.getByRole('heading', { level: 3 }).nth(2)).toBeVisible()
			expect(await dialog.evaluate(element => element.getBoundingClientRect().right)).toBeLessThanOrEqual(viewport.width)
			if (viewport.width === 1440) {
				await dialog.getByRole('button', { name: 'Got it' }).click()
				await expect(dialog).toHaveCount(0)
				await expect.poll(stored).toEqual({ enabled: true, seenVersion: releaseLine })
				await page.reload()
				await expect(page.getByRole('heading', { name: 'Galleries', level: 1 })).toBeVisible()
				await expect(dialog).toHaveCount(0)
				expect((await request.put(preferences, { headers, data: { preferences: { releaseHighlights: { enabled: true, seenVersion: '0.1' } } } })).ok()).toBe(true)
			} else {
				await dialog.getByRole('checkbox', { name: /Show what’s new after updates/ }).uncheck({ force: true })
				await dialog.getByRole('button', { name: 'Read all changes' }).click()
				await expect(page).toHaveURL(/#whats-new$/)
				await expect(page.getByRole('heading', { name: 'What’s new in Proofing Gallery', level: 1 })).toBeVisible()
				await expect.poll(stored).toEqual({ enabled: false, seenVersion: releaseLine })
			}
			await context.close()
		}
	} finally {
		await request.put(preferences, { headers, data: { preferences: { releaseHighlights: { enabled: false, seenVersion: null } } } })
	}
})
