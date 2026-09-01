import { expect, test } from '@playwright/test'

const auth = `Basic ${Buffer.from('admin:admin').toString('base64')}`
const headers = { Authorization: auth, 'OCS-APIRequest': 'true' }
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

async function fileId(response: Response): Promise<number> {
	const xml = await response.text()
	return Number(xml.match(/<(?:oc:)?fileid>(\d+)<\/(?:oc:)?fileid>/)?.[1])
}

test('event delivery exposes shared and assigned folders but rejects siblings', async ({ page, request, baseURL }) => {
	test.setTimeout(60_000)
	const dav = `${baseURL}/remote.php/dav/files/admin/ProofingGalleryE2EEvent`
	await request.delete(dav, { headers })
	expect((await request.fetch(dav, { method: 'MKCOL', headers })).status()).toBe(201)
	for (const folder of ['Allgemein', 'Anna', 'Ben', 'Leer']) {
		expect((await request.fetch(`${dav}/${folder}`, { method: 'MKCOL', headers })).status()).toBe(201)
	}
	for (const [folder, name] of [['Allgemein', 'event.png'], ['Anna', 'anna.png'], ['Ben', 'ben.png']]) {
		expect((await request.put(`${dav}/${folder}/${name}`, { headers: { ...headers, 'Content-Type': 'image/png' }, data: png })).ok()).toBe(true)
	}
	const propfind = { method: 'PROPFIND', headers: { ...headers, Depth: '0', 'Content-Type': 'application/xml' }, data: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' }
	const folderId = await fileId(await request.fetch(dav, propfind))
	const benFileId = await fileId(await request.fetch(`${dav}/Ben/ben.png`, propfind))
	expect(folderId).toBeGreaterThan(0)
	expect(benFileId).toBeGreaterThan(0)

	const galleries = `${baseURL}/ocs/v2.php/apps/proofing_gallery/api/v1/galleries`
	const galleryResponse = await request.post(`${galleries}?format=json`, { headers, data: { folderId, title: 'E2E Event privacy', settings: { mode: 'presentation' } } })
	expect(galleryResponse.status()).toBe(201)
	const gallery = await galleryResponse.json() as { id: number }
	const publishResponse = await request.post(`${galleries}/${gallery.id}/publish?format=json`, { headers, data: { allowDownloads: true } })
	expect(publishResponse.status()).toBe(200)

	const eventPreview = await request.get(`${galleries}/${gallery.id}/event?format=json`, { headers })
	expect(eventPreview.status()).toBe(200)
	const preview = await eventPreview.json() as { suggested: boolean, folders: Array<{ path: string, mediaCount: number }> }
	expect(preview.suggested).toBe(false)
	expect(preview.folders.find(folder => folder.path === 'Anna')?.mediaCount).toBe(1)

	const deliveryResponse = await request.post(`${galleries}/${gallery.id}/event/recipients?format=json`, {
		headers,
		data: { sharedRoots: ['Allgemein'], recipients: [{ folderPath: 'Anna', name: 'Anna', email: '', locale: 'de', pin: '' }] },
	})
	expect(deliveryResponse.status()).toBe(201)
	const delivery = await deliveryResponse.json() as { items: Array<{ link: { url: string } }> }
	const token = new URL(delivery.items[0].link.url).pathname.split('/').filter(Boolean).at(-1)
	expect(token).toBeTruthy()

	const publicEndpoint = `${baseURL}/index.php/apps/proofing_gallery/public/${token}`
	const root = await request.get(`${publicEndpoint}/gallery`).then(response => response.json()) as { items: Array<{ name: string, folder: boolean }> }
	expect(root.items.map(item => item.name).sort()).toEqual(['Allgemein', 'Anna'])
	const forbiddenPreview = await request.get(`${publicEndpoint}/preview/${benFileId}/400/300`)
	expect(forbiddenPreview.status()).toBe(404)
	const traversal = await request.get(`${publicEndpoint}/gallery?path=Ben`)
	expect(traversal.status()).toBe(404)

	const publicDav = await request.fetch(`${baseURL}/public.php/dav/files/${token}/`, {
		method: 'PROPFIND',
		headers: { Depth: '1', Authorization: `Basic ${Buffer.from(`${token}:`).toString('base64')}` },
	})
	expect(publicDav.status()).toBe(207)
	const publicDavListing = await publicDav.text()
	expect(publicDavListing).not.toContain('Allgemein')
	expect(publicDavListing).not.toContain('Anna')
	expect(publicDavListing).not.toContain('Ben')

	await page.goto(`${baseURL}/apps/proofing_gallery/`)
	await page.getByRole('textbox', { name: /Account name/ }).fill('admin')
	await page.getByRole('textbox', { name: 'Password' }).fill('admin')
	await page.getByRole('button', { name: 'Log in', exact: true }).click()
	await page.goto(`${baseURL}/apps/proofing_gallery/#gallery/${gallery.id}/share`)
	await expect(page.getByRole('heading', { name: 'Private event deliveries' })).toBeVisible()
	await expect(page.getByText('Anna · published')).toBeVisible()
	await page.setViewportSize({ width: 390, height: 844 })
	const manager = page.locator('.event-manager')
	expect(await manager.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)
})
