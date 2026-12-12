import { readFile } from 'node:fs/promises'
import { chromium, firefox, webkit, expect, test } from '@playwright/test'

const engines = process.env.E2E_CROSS_BROWSER === '1' ? { chromium, firefox, webkit } : { chromium }

for (const [name, engine] of Object.entries(engines)) {
	test(`review viewer keeps pins, long threads and zoom reachable in ${name}`, async ({ baseURL }) => {
		test.setTimeout(90_000)
		const browser = await engine.launch()
		const context = await browser.newContext({ viewport: { width: 1100, height: 560 } })
		try {
			const page = await context.newPage()
			const { token } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { token: string }
			const endpoint = `${baseURL}/index.php/apps/proofing_gallery/public/${token}`
			const session = await context.request.post(`${endpoint}/session`, { data: { displayName: `Viewer ${name}` } }).then(r => r.json())
			const files = await context.request.get(`${endpoint}/gallery`).then(r => r.json())
			const fileId = files.items.find((file: { name: string }) => file.name === 'proof.png').id as number
			const headers = { 'X-Proofing-Nonce': session.nonce as string }
			const rootResponse = await context.request.post(`${endpoint}/collaboration/media/${fileId}/comments`, { headers, data: { body: `Root ${name}`, annotation: { x: 5000, y: 5000, width: 800, height: 800 } } })
			expect(rootResponse.status()).toBe(201)
			const root = (await rootResponse.json()).id as number
			for (let index = 0; index < 20; index++) {
				const reply = await context.request.post(`${endpoint}/collaboration/media/${fileId}/comments`, { headers, data: { body: `Reply ${index} ${name}: Please inspect this detail carefully.`, parentId: root } })
				expect(reply.status()).toBe(201)
			}
			await page.goto(`${baseURL}/s/${token}`)
			await page.getByRole('button', { name: /^Open proof\.png(?:\.|$)/ }).click()
			const image = page.locator('.pswp__item[aria-hidden="false"] .proofing-zoom-image')
			await expect(image).toBeVisible()
			const before = (await image.boundingBox())!
			await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
			await page.mouse.wheel(0, -300)
			await expect.poll(async () => (await image.boundingBox())!.width).toBeGreaterThan(before.width * 1.2)
			const zoomed = (await image.boundingBox())!
			await page.mouse.move(before.x + before.width / 2 - 70, before.y + before.height / 2 - 50)
			await page.mouse.down({ button: 'right' })
			await page.mouse.move(before.x + before.width / 2 + 90, before.y + before.height / 2 + 40, { steps: 6 })
			await page.mouse.up({ button: 'right' })
			await expect.poll(async () => (await image.boundingBox())!.x).toBeGreaterThan(zoomed.x + 20)
			expect(await page.locator('.annotation-composer').count()).toBe(0)
			const marker = page.locator('.annotation-marker--selected')
			// Select through Pins as well: coincident pins must remain individually reachable.
			await page.getByRole('button', { name: /^Feedback(?:, \d+)?$/ }).click()
			await page.getByRole('tab', { name: 'On a spot' }).click()
			const thread = page.locator('.pin-thread').filter({ has: page.locator(`[aria-controls="pin-thread-${root}"]`) })
			await thread.locator('.pin-thread__open').click()
			const modal = page.locator('ion-modal.lightbox-feedback-sheet')
			await expect(modal.getByText(`Root ${name}`, { exact: true })).toBeVisible()
			const bounds = await modal.evaluate(element => element.shadowRoot!.querySelector('[part="content"]')!.getBoundingClientRect().toJSON())
			expect(bounds.top).toBeGreaterThanOrEqual(0)
			expect(bounds.bottom).toBeLessThanOrEqual(560)
			const content = modal.locator('ion-content')
			await content.evaluate(async element => {
				const scroll = await (element as HTMLElement & { getScrollElement(): Promise<HTMLElement> }).getScrollElement()
				scroll.scrollTop = scroll.scrollHeight
			})
			await expect(modal.getByText(`Reply 19 ${name}: Please inspect this detail carefully.`, { exact: true })).toBeVisible()
			await expect(modal.locator('.annotation-reply-form textarea')).toBeVisible()
			await page.screenshot({ path: `test-results/review-thread-${name}.png` })
			await page.keyboard.press('Escape')
			await expect(modal).toBeHidden()
			expect(await marker.count()).toBe(1)
			await page.screenshot({ path: `test-results/review-${name}.png` })
			await page.setViewportSize({ width: 390, height: 560 })
			await page.getByRole('button', { name: /^Feedback(?:, \d+)?$/ }).click()
			await page.getByRole('tab', { name: 'On a spot' }).click()
			await thread.locator('.pin-thread__open').click()
			await expect(modal.locator('.annotation-reply-form textarea')).toBeVisible()
			const mobileBounds = await modal.evaluate(element => element.shadowRoot!.querySelector('[part="content"]')!.getBoundingClientRect().toJSON())
			expect(mobileBounds.left).toBeGreaterThanOrEqual(0)
			expect(mobileBounds.right).toBeLessThanOrEqual(390)
			expect(mobileBounds.top).toBeGreaterThanOrEqual(0)
			expect(mobileBounds.bottom).toBeLessThanOrEqual(560)
			await page.screenshot({ path: `test-results/review-thread-mobile-${name}.png` })
		} finally {
			await context.close()
			await browser.close()
		}
	})
}

test('touch panning reaches both image edges and never creates a pin after a drag', async ({ browser, baseURL }) => {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
	try {
		const page = await context.newPage()
		const { token } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { token: string }
		await page.goto(`${baseURL}/s/${token}`)
		await page.getByRole('button', { name: /^Open proof\.png(?:\.|$)/ }).click()
	const image = page.locator('.pswp__item[aria-hidden="false"] .proofing-zoom-image')
		await expect(image).toBeVisible()
		const before = (await image.boundingBox())!
		const center = { x: before.x + before.width / 2, y: before.y + before.height / 2 }
		const touch = await context.newCDPSession(page)
		const points = (distance: number) => [{ id: 1, x: center.x - distance, y: center.y }, { id: 2, x: center.x + distance, y: center.y }]
		await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points(30) })
		for (const distance of [40, 50, 60, 70, 80]) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: points(distance) })
		await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
		await expect.poll(async () => (await image.boundingBox())!.width).toBeGreaterThan(before.width * 1.5)
		const pan = async (fromX: number, toX: number) => {
			await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 3, x: fromX, y: center.y + 90 }] })
			for (let step = 1; step <= 8; step++) await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 3, x: fromX + (toX - fromX) * step / 8, y: center.y + 90 }] })
			await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
		}
		for (let i = 0; i < 5; i++) await pan(80, 300)
		await expect.poll(async () => Math.abs((await image.boundingBox())!.x - before.x)).toBeLessThan(2)
		for (let i = 0; i < 5; i++) await pan(300, 80)
		await expect.poll(async () => {
			const bounds = (await image.boundingBox())!
			return Math.abs(bounds.x + bounds.width - before.x - before.width)
		}).toBeLessThan(2)
		await expect(page.locator('.annotation-composer')).toHaveCount(0)
		await expect(page.getByRole('dialog', { name: 'proof.png', exact: true })).toBeVisible()
		await page.screenshot({ path: 'test-results/review-touch-390.png' })
		await touch.detach()
	} finally {
		await context.close()
	}
})


const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }

for (const viewMode of ['folder', 'recursive'] as const) test(`${viewMode}: returning clients and open lightboxes receive replaced image bytes without clearing caches`, async ({ page, request, baseURL }) => {
	test.setTimeout(90_000)
	const folder = `ProofingGalleryReplacement-${viewMode}-${Date.now()}`
	const dav = `${baseURL}/remote.php/dav/files/admin/${folder}`
	const imageDav = viewMode === 'recursive' ? `${dav}/048` : dav
	const galleries = `${baseURL}/ocs/v2.php/apps/proofing_gallery/api/v1/galleries`
	let galleryId: number | undefined
	const png = async (color: string) => Buffer.from(await page.evaluate(value => {
		const canvas = document.createElement('canvas')
		canvas.width = canvas.height = 64
		const context = canvas.getContext('2d')!
		context.fillStyle = value; context.fillRect(0, 0, 64, 64)
		return canvas.toDataURL('image/png').split(',')[1]!
	}, color), 'base64')
	const red = await png('#ff0000'), blue = await png('#0000ff'), green = await png('#00ff00')
	await page.clock.install()
	try {
		expect((await request.fetch(dav, { method: 'MKCOL', headers })).status()).toBe(201)
		if (viewMode === 'recursive') expect((await request.fetch(imageDav, { method: 'MKCOL', headers })).status()).toBe(201)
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
			if (viewMode === 'recursive') expect((await request.post(`${galleries}/${galleryId}/media/index?format=json`, { headers })).status()).toBe(200)
			const source = await request.head(`${imageDav}/048_02.png`, { headers })
			const etag = source.headers().etag?.replaceAll('"', '')
			expect(etag).toBeTruthy()
			await expect.poll(async () => {
				const response = await request.get(`${baseURL}/apps/proofing_gallery/public/${token}/gallery?mediaRefresh=true`)
				return (await response.json() as { items: Array<{ name: string; etag: string }> }).items.find(item => item.name === '048_02.png')?.etag
			}, { timeout: 20_000 }).toBe(etag)
		}
		await waitForIndex()
		const url = `${baseURL}/s/${token}`
		await page.goto(url)
		const tile = page.getByRole('button', { name: 'Open 048_02.png' })
		const image = tile.locator('img')
		await expect(image).toBeVisible()
		const firstUrl = await image.getAttribute('src')
		expect(firstUrl).toContain('v=')
		const original = await request.get(new URL(firstUrl!, baseURL).href)
		expect(original.headers()['cache-control']).toContain('no-cache')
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
		// An old, previously cached URL must also revalidate to the current bytes.
		const oldUrl = await request.get(new URL(firstUrl!, baseURL).href)
		expect(await oldUrl.body()).toEqual(await updated.body())

		await tile.click()
		const dialog = page.getByRole('dialog', { name: '048_02.png' })
		await expect(dialog).toBeVisible()
		const detail = dialog.locator('.pswp__item[aria-hidden="false"] .proofing-zoom-image')
		await expect(detail).toBeVisible()
		const previousDetailUrl = await detail.getAttribute('src')
		expect((await request.put(`${imageDav}/048_02.png`, { headers, data: green })).status()).toBe(204)
		await waitForIndex()
		const refreshed = page.waitForResponse(response => response.url().includes('mediaRefresh=true') && response.ok())
		await page.clock.fastForward(31_000)
		await refreshed
		await expect(dialog).toBeVisible()
		await expect(detail).not.toHaveAttribute('src', previousDetailUrl!)
		await expect(image).not.toHaveAttribute('src', updatedUrl!)
		for (const refreshedImage of [image, detail]) await expect.poll(async () => refreshedImage.evaluate(async element => {
			const image = element as HTMLImageElement
			await image.decode()
			const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1
			const context = canvas.getContext('2d')!; context.drawImage(image, 0, 0, 1, 1)
			const [red, green, blue] = context.getImageData(0, 0, 1, 1).data
			return green! > 240 && red! < 15 && blue! < 15
		})).toBe(true)
	} finally {
		if (galleryId !== undefined) await request.delete(`${galleries}/${galleryId}?format=json`, { headers })
		await request.delete(dav, { headers })
	}
})
