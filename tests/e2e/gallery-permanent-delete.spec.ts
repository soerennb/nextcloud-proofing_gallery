import type { APIRequestContext, Page } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

test.setTimeout(120_000)
const exec = promisify(execFile)
const tinyPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const auth = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}` }
const headers = { ...auth, 'OCS-APIRequest': 'true' }
const galleries = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
const dav = '/remote.php/dav/files/admin'

async function login(page: Page) {
	await page.goto('/apps/proofing_gallery/')
	await page.getByRole('textbox', { name: /Account name/ }).fill('admin')
	await page.getByRole('textbox', { name: 'Password' }).fill('admin')
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await expect(page.getByRole('heading', { name: 'Galleries', level: 1 })).toBeVisible()
	await page.getByRole('button', { name: 'Gallery archive', exact: true }).click()
	await expect(page.getByRole('heading', { name: 'Gallery archive', level: 1 })).toBeVisible()
}

async function folderId(request: APIRequestContext, path: string): Promise<number> {
	const response = await request.fetch(`${dav}/${path}/`, {
		method: 'PROPFIND',
		headers: { ...auth, Depth: '0', 'Content-Type': 'application/xml' },
		data: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>',
	})
	expect(response.status()).toBe(207)
	return Number(/<oc:fileid>(\d+)<\/oc:fileid>/.exec(await response.text())?.[1])
}

/** An archived gallery on its own new folder with one photo. */
async function archivedGallery(request: APIRequestContext, name: string): Promise<{ id: number, title: string }> {
	expect((await request.fetch(`${dav}/${name}/`, { method: 'MKCOL', headers: auth })).status()).toBe(201)
	expect((await request.put(`${dav}/${name}/photo.png`, { headers: auth, data: tinyPng })).status()).toBeLessThan(300)
	const title = `E2E Delete ${name}`
	const created = await request.post(`${galleries}?format=json`, { headers: { ...headers, 'Content-Type': 'application/json' }, data: { folderId: await folderId(request, name), title } })
	expect(created.status()).toBe(201)
	const id = (await created.json() as { id: number }).id
	expect((await request.delete(`${galleries}/${id}?format=json`, { headers })).status()).toBe(200)
	return { id, title }
}

async function cleanup(request: APIRequestContext, name: string, id: number) {
	await request.delete(`${dav}/${name}/`, { headers: auth })
	const trash = await request.fetch('/remote.php/dav/trashbin/admin/trash/', { method: 'PROPFIND', headers: { ...auth, Depth: '1' } })
	for (const entry of (await trash.text()).matchAll(/trash\/([^<"]+?)\/?<\/d:href>/g)) {
		if (decodeURIComponent(entry[1]).startsWith(name)) {
			await request.delete(`/remote.php/dav/trashbin/admin/trash/${entry[1]}`, { headers: auth })
		}
	}
	// Every test leaves the gallery archived without an active request, or already deleted.
	await request.post(`${galleries}/${id}/privacy/purge?format=json`, { headers: { ...headers, 'Content-Type': 'application/json' }, data: { immediate: true } }).catch(() => {})
}

test('an archived gallery is deleted now together with its folder, which goes to the trash', async ({ page, request }) => {
	const name = `e2e-delete-now-${Date.now()}`
	const gallery = await archivedGallery(request, name)
	try {
		await login(page)
		const row = page.locator('.gallery-row').filter({ hasText: gallery.title })
		await row.getByRole('button', { name: `Actions for ${gallery.title}` }).click()
		await page.getByRole('menuitem', { name: 'Delete permanently…' }).click()

		const dialog = page.getByRole('dialog', { name: `Delete “${gallery.title}” permanently` })
		await expect(dialog).toBeVisible()
		await dialog.getByText('Now – cannot be cancelled').click()
		await dialog.getByText(`Also move the folder /${name}`).click()
		const submit = dialog.getByRole('button', { name: 'Delete now' })
		await expect(submit).toBeDisabled()
		await dialog.getByRole('textbox', { name: 'Type the gallery title to confirm' }).fill(gallery.title)
		await submit.click()

		await expect(dialog).toHaveCount(0)
		await expect(page.getByText('Gallery deleted.').first()).toBeVisible()
		await expect(row).toHaveCount(0)
		expect((await request.get(`${galleries}/${gallery.id}?format=json`, { headers })).status()).toBe(404)
		expect((await request.fetch(`${dav}/${name}/`, { method: 'PROPFIND', headers: { ...auth, Depth: '0' } })).status()).toBe(404)
		const trash = await request.fetch('/remote.php/dav/trashbin/admin/trash/', { method: 'PROPFIND', headers: { ...auth, Depth: '1' } })
		expect(await trash.text()).toContain(name)
	} finally {
		await cleanup(request, name, gallery.id)
	}
})

test('a scheduled deletion keeps the gallery and its files and can be cancelled', async ({ page, request }) => {
	const name = `e2e-delete-later-${Date.now()}`
	const gallery = await archivedGallery(request, name)
	try {
		await login(page)
		const row = page.locator('.gallery-row').filter({ hasText: gallery.title })
		await row.getByRole('button', { name: `Actions for ${gallery.title}` }).click()
		await page.getByRole('menuitem', { name: 'Delete permanently…' }).click()

		const dialog = page.getByRole('dialog', { name: `Delete “${gallery.title}” permanently` })
		await expect(dialog.getByRole('textbox', { name: 'Type the gallery title to confirm' })).toHaveCount(0)
		await dialog.getByRole('button', { name: 'Schedule deletion' }).click()
		await expect(dialog).toHaveCount(0)
		await expect(page.getByText(/Deletion scheduled for/).first()).toBeVisible()
		await expect(row).toBeVisible()
		// The archive card shows the date, also after a reload, and offers to cancel instead of to delete.
		await expect(row.getByText(/^Will be deleted on /)).toBeVisible()
		await page.reload()
		await expect(page.getByRole('heading', { name: 'Gallery archive', level: 1 })).toBeVisible()
		await expect(row.getByText(/^Will be deleted on /)).toBeVisible()

		const privacy = await (await request.get(`${galleries}/${gallery.id}/privacy?format=json`, { headers })).json() as { activeRequest: { id: number, immediate: boolean, deleteSource: boolean } }
		expect(privacy.activeRequest).toMatchObject({ immediate: false, deleteSource: false })
		await row.getByRole('button', { name: `Actions for ${gallery.title}` }).click()
		await expect(page.getByRole('menuitem', { name: 'Delete permanently…' })).toHaveCount(0)
		await page.getByRole('menuitem', { name: 'Cancel deletion' }).click()
		await expect(page.getByText('Deletion cancelled. The gallery stays in the archive.').first()).toBeVisible()
		await expect(row.getByText(/^Will be deleted on /)).toHaveCount(0)
		const cancelled = await (await request.get(`${galleries}/${gallery.id}/privacy?format=json`, { headers })).json() as { activeRequest: unknown }
		expect(cancelled.activeRequest).toBeNull()
		expect((await request.fetch(`${dav}/${name}/photo.png`, { method: 'PROPFIND', headers: { ...auth, Depth: '0' } })).status()).toBe(207)
	} finally {
		await cleanup(request, name, gallery.id)
	}
})

test('the folder offer is withheld while another gallery uses the folder', async ({ request }) => {
	const name = `e2e-delete-shared-${Date.now()}`
	const gallery = await archivedGallery(request, name)
	const other = await request.post(`${galleries}?format=json`, { headers: { ...headers, 'Content-Type': 'application/json' }, data: { folderId: await folderId(request, name), title: `E2E Delete other ${name}` } })
	expect(other.status()).toBe(201)
	const otherId = (await other.json() as { id: number }).id
	try {
		const privacy = await (await request.get(`${galleries}/${gallery.id}/privacy?format=json`, { headers })).json() as { source: { available: boolean, reason: string } }
		expect(privacy.source).toMatchObject({ available: false, reason: 'in_use' })
		const refused = await request.post(`${galleries}/${gallery.id}/privacy/purge?format=json`, { headers: { ...headers, 'Content-Type': 'application/json' }, data: { immediate: true, deleteSource: true } })
		expect(refused.status()).toBe(422)
	} finally {
		expect((await request.delete(`${galleries}/${otherId}?format=json`, { headers })).status()).toBe(200)
		await request.post(`${galleries}/${otherId}/privacy/purge?format=json`, { headers: { ...headers, 'Content-Type': 'application/json' }, data: { immediate: true } })
		await cleanup(request, name, gallery.id)
	}
})

test('several archived galleries are deleted together from the selection bar', async ({ page, request }) => {
	const stamp = Date.now()
	const first = await archivedGallery(request, `e2e-delete-bulk-a-${stamp}`)
	const second = await archivedGallery(request, `e2e-delete-bulk-b-${stamp}`)
	try {
		await login(page)
		await page.getByRole('checkbox', { name: `Select ${first.title}` }).check()
		await page.getByRole('checkbox', { name: `Select ${second.title}` }).check()
		await page.getByRole('region', { name: 'Selected galleries' }).getByRole('button', { name: 'Delete permanently…' }).click()

		const dialog = page.getByRole('dialog', { name: 'Delete 2 galleries permanently' })
		await expect(dialog.getByText('2 of 2 folders can be moved')).toBeVisible()
		await dialog.getByText('Now – cannot be cancelled').click()
		await dialog.getByText('Also move source folders to the Nextcloud trash where possible').click()
		await dialog.getByRole('textbox', { name: 'Type the number of galleries (2) to confirm' }).fill('2')
		await dialog.getByRole('button', { name: 'Delete now' }).click()

		await expect(dialog).toHaveCount(0)
		await expect(page.getByText('2 galleries deleted.').first()).toBeVisible()
		for (const gallery of [first, second]) {
			await expect(page.locator('.gallery-row').filter({ hasText: gallery.title })).toHaveCount(0)
			expect((await request.get(`${galleries}/${gallery.id}?format=json`, { headers })).status()).toBe(404)
		}
		await expect(page.getByRole('region', { name: 'Selected galleries' })).toHaveCount(0)
	} finally {
		await cleanup(request, `e2e-delete-bulk-a-${stamp}`, first.id)
		await cleanup(request, `e2e-delete-bulk-b-${stamp}`, second.id)
	}
})

test('administrators delete galleries with occ, which only reports without --force', async ({ request }) => {
	const name = `e2e-delete-occ-${Date.now()}`
	const gallery = await archivedGallery(request, name)
	const occ = (...args: string[]) => exec('docker', ['compose', 'exec', '-T', '--user', 'www-data', 'nextcloud', 'php', 'occ', 'proofing_gallery:gallery:delete', ...args])
	try {
		const report = await occ(String(gallery.id), '--now', '--with-folder')
		expect(report.stdout).toContain(`Would delete ${gallery.id} "${gallery.title}" (owner admin) now`)
		expect(report.stdout).toContain(`source folder to trash: /${name}`)
		expect(report.stdout).toContain('Nothing was changed')
		expect((await request.get(`${galleries}/${gallery.id}?format=json`, { headers })).status()).toBe(200)

		const deleted = await occ(String(gallery.id), '--now', '--with-folder', '--force')
		expect(deleted.stdout).toContain(`Deleted ${gallery.id}`)
		expect((await request.get(`${galleries}/${gallery.id}?format=json`, { headers })).status()).toBe(404)
		expect((await request.fetch(`${dav}/${name}/`, { method: 'PROPFIND', headers: { ...auth, Depth: '0' } })).status()).toBe(404)
		await expect(occ('999999999', '--force')).rejects.toMatchObject({ stdout: expect.stringContaining('999999999: gallery not found') })
	} finally {
		await cleanup(request, name, gallery.id)
	}
})

test('the permanent deletion smoke covers derivatives, nested galleries and the trash', async () => {
	const { stdout } = await exec('docker', ['compose', 'exec', '-T', '--user', 'www-data', 'nextcloud', 'php', '/var/www/html/custom_apps/proofing_gallery/tests/smoke/GalleryPermanentDelete.php'])
	expect(stdout).toContain('Permanent gallery deletion verified.')
})
