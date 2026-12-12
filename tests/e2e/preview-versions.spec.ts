import { expect, test } from '@playwright/test'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }

for (const viewMode of ['folder', 'recursive'] as const) {
	test(`${viewMode}: returning clients receive replaced image bytes without clearing caches`, async ({ page, request, baseURL }) => {
		test.setTimeout(90_000)
		const folder = `ProofingGalleryReplacement-${viewMode}-${Date.now()}`
		const dav = `${baseURL}/remote.php/dav/files/admin/${folder}`
		const imageDav = viewMode === 'recursive' ? `${dav}/048` : dav
		const galleries = `${baseURL}/ocs/v2.php/apps/proofing_gallery/api/v1/galleries`
		let galleryId: number | undefined
		const png = async (color: string) => Buffer.from(await page.evaluate((value) => {
			const canvas = document.createElement('canvas')
			canvas.width = canvas.height = 64
			const context = canvas.getContext('2d')!
			context.fillStyle = value
			context.fillRect(0, 0, 64, 64)
			return canvas.toDataURL('image/png').split(',')[1]!
		}, color), 'base64')
		const red = await png('#ff0000'), blue = await png('#0000ff')
		try {
			expect((await request.fetch(dav, { method: 'MKCOL', headers })).status()).toBe(201)
			if (viewMode === 'recursive') {
				expect((await request.fetch(imageDav, { method: 'MKCOL', headers })).status()).toBe(201)
			}
			expect((await request.put(`${imageDav}/048_02.png`, { headers, data: red })).ok()).toBe(true)
			const properties = await request.fetch(dav, { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
			const folderId = Number((await properties.text()).match(/<(?:oc:)?fileid>(\d+)<\/(?:oc:)?fileid>/)?.[1])
			expect(folderId).toBeGreaterThan(0)
			const created = await request.post(`${galleries}?format=json`, { headers, data: { folderId, title: 'Image replacement regression', settings: { mode: 'presentation', publicLocale: 'en' } } })
			expect(created.status()).toBe(201)
			galleryId = (await created.json() as { id: number }).id
			const published = await request.post(`${galleries}/${galleryId}/publish?format=json`, { headers, data: { allowDownloads: false } })
			expect(published.ok()).toBe(true)
			let token = (await published.json() as { gallery: { shareToken: string } }).gallery.shareToken
			if (viewMode === 'recursive') {
				const link = await request.post(`${galleries}/${galleryId}/public-links?format=json`, { headers, data: { name: 'Recursive replacement regression', viewMode } })
				expect(link.status()).toBe(201)
				token = new URL((await link.json() as { url: string }).url).pathname.split('/').at(-1)!
			}
			const waitForIndex = async () => {
				if (viewMode === 'recursive') {
					expect((await request.post(`${galleries}/${galleryId}/media/index?format=json`, { headers })).status()).toBe(200)
				}
				const source = await request.head(`${imageDav}/048_02.png`, { headers })
				const etag = source.headers().etag?.replaceAll('"', '')
				expect(etag).toBeTruthy()
				await expect.poll(async () => {
					const response = await request.get(`${baseURL}/apps/proofing_gallery/public/${token}/gallery`)
					return (await response.json() as { items: Array<{ name: string, etag: string }> }).items.find((item) => item.name === '048_02.png')?.etag
				}, { timeout: 20_000 }).toBe(etag)
			}
			await waitForIndex()
			const url = `${baseURL}/s/${token}`
			await page.goto(url)
			const tile = page.locator('[data-media-name="048_02.png"]').first()
			const image = tile.locator('img')
			await expect(image).toBeVisible()
			const firstUrl = await image.getAttribute('src')
			expect(firstUrl).toContain('v=')
			const original = await request.get(new URL(firstUrl!, baseURL).href)
			// The URL names the current version, so it may be cached for good.
			expect(original.headers()['cache-control']).toContain('immutable')
			expect(original.headers().etag).toBeTruthy()
			const unchanged = await request.get(new URL(firstUrl!, baseURL).href, { headers: { 'If-None-Match': original.headers().etag! } })
			expect(unchanged.status()).toBe(304)

			// Keep this browser context and its HTTP cache across a normal revisit.
			expect((await request.put(`${imageDav}/048_02.png`, { headers, data: blue })).status()).toBe(204)
			await waitForIndex()
			await page.goto(url)
			await expect(image).toBeVisible()
			await expect(image).not.toHaveAttribute('src', firstUrl!)
			const updatedUrl = await image.getAttribute('src')
			const updated = await request.get(new URL(updatedUrl!, baseURL).href)
			expect(updated.headers().etag).not.toBe(original.headers().etag)
			expect(await updated.body()).not.toEqual(await original.body())
			expect(updated.headers()['cache-control']).toContain('immutable')
			// An old, previously cached URL must revalidate to the current bytes.
			const oldUrl = await request.get(new URL(firstUrl!, baseURL).href)
			expect(oldUrl.headers()['cache-control']).toContain('no-cache')
			expect(await oldUrl.body()).toEqual(await updated.body())
		} finally {
			if (galleryId !== undefined) {
				await request.delete(`${galleries}/${galleryId}?format=json`, { headers })
			}
			await request.delete(dav, { headers })
		}
	})
}
