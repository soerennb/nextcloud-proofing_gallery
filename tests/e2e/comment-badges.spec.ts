import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, request as requests, test } from '@playwright/test'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'

test('comment badges count descendant images and clear only for the viewer opening a photo', async ({ browser, baseURL }, testInfo) => {
	test.setTimeout(120_000)
	const owner = await requests.newContext({ baseURL, extraHTTPHeaders: headers })
	const reviewer = await browser.newContext({ baseURL, viewport: { width: 1280, height: 900 } })
	const author = await requests.newContext({ baseURL })
	const dav = `/remote.php/dav/files/admin/CommentBadges-${randomUUID()}`
	let galleryId: number | undefined
	try {
		for (const path of ['', '/Album', '/Album/Nested']) expect((await owner.fetch(dav + path, { method: 'MKCOL' })).status()).toBe(201)
		const image = await readFile('tests/e2e/fixtures/kiosk.jpg')
		for (const path of ['/Album/a.jpg', '/Album/Nested/b.jpg']) expect((await owner.put(dav + path, { data: image })).status()).toBe(201)
		const xml = await owner.fetch(dav, { method: 'PROPFIND', headers: { Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' }).then(r => r.text())
		const folderId = Number(xml.match(/<(?:oc:)?fileid>(\d+)<\/(?:oc:)?fileid>/)?.[1])
		const created = await owner.post(`${api}?format=json`, { data: { folderId, title: 'Comment badge acceptance', settings: { mode: 'collaboration', publicLocale: 'en', review: { comments: true, visibility: 'collaborative' }, presentation: { accentColor: '#1676d2', motionPreset: 'off' } } } })
		expect(created.status(), await created.text()).toBe(201)
		galleryId = (await created.json()).id as number
		const published = await owner.post(`${api}/${galleryId}/publish?format=json`, { data: { allowDownloads: true } })
		expect(published.ok()).toBe(true)
		const token = (await published.json()).gallery.shareToken as string
		const endpoint = `/index.php/apps/proofing_gallery/public/${token}`
		const join = async (request: typeof author, displayName: string) => request.post(`${endpoint}/session`, { data: { displayName } }).then(r => r.json())
		const writer = await join(author, 'Author')
		await join(reviewer.request, 'Reviewer')
		const folderPage = await author.get(`${endpoint}/gallery`).then(r => r.json())
		const albumId = folderPage.items.find((item: { name: string }) => item.name === 'Album').id as number
		const album = await author.get(`${endpoint}/gallery?path=Album`).then(r => r.json())
		const firstId = album.items.find((item: { name: string }) => item.name === 'a.jpg').id as number
		const nested = await author.get(`${endpoint}/gallery?path=Album%2FNested`).then(r => r.json())
		const secondId = nested.items.find((item: { name: string }) => item.name === 'b.jpg').id as number
		const add = async (fileId: number, pinned = false) => {
			const response = await author.post(`${endpoint}/collaboration/media/${fileId}/comments`, { headers: { 'X-Proofing-Nonce': writer.nonce }, data: { body: pinned ? 'Please review this pinned detail.' : 'Please review this detail.', ...(pinned ? { annotation: { x: 5000, y: 5000, width: 800, height: 800 } } : {}) } })
			expect(response.status(), await response.text()).toBe(201)
			return (await response.json()).id as number
		}
		for (let i = 0; i < 10; i++) await add(firstId)
		await add(firstId, true)
		const nestedRoot = await add(secondId, true)
		const nestedResolution = `${endpoint}/collaboration/media/${secondId}/threads/${nestedRoot}/resolution`
		const nestedSummary = () => reviewer.request.get(`${endpoint}/collaboration/comment-badges?fileIds=${secondId},${albumId}`).then(r => r.json())
		expect((await nestedSummary()).items[albumId]).toEqual({ count: 2, hasUnread: true })
		expect((await author.put(nestedResolution, { headers: { 'X-Proofing-Nonce': writer.nonce }, data: { resolved: true } })).ok()).toBe(true)
		expect((await nestedSummary()).items[secondId]).toEqual({ count: 0, hasUnread: false })
		expect((await nestedSummary()).items[albumId]).toEqual({ count: 1, hasUnread: true })
		expect((await author.put(nestedResolution, { headers: { 'X-Proofing-Nonce': writer.nonce }, data: { resolved: false } })).ok()).toBe(true)
		expect((await nestedSummary()).items[secondId]).toEqual({ count: 1, hasUnread: true })
		expect((await nestedSummary()).items[albumId]).toEqual({ count: 2, hasUnread: true })
		const page = await reviewer.newPage()
		await page.goto(`/s/${token}`)
		const folder = page.locator('.media-tile').filter({ has: page.getByRole('button', { name: /^Open folder Album/ }) })
		await expect(folder.locator('.comment-badge')).toHaveAttribute('aria-label', '2 images with comments. New comments')
		await expect(folder.locator('.comment-badge')).toHaveClass(/comment-badge--unread/)
		await page.screenshot({ path: testInfo.outputPath('folder-comments-desktop.png') })
		await folder.getByRole('button').click()
		const photo = page.getByRole('button', { name: /^Open a\.jpg/ })
		await expect(photo.locator('.comment-badge__count')).toHaveText('9+')
		await expect(photo.locator('.comment-badge')).toHaveClass(/comment-badge--unread/)
		await photo.click()
		await expect(page.locator('.lightbox-shell')).toBeVisible()
		await expect.poll(async () => reviewer.request.get(`${endpoint}/collaboration/comment-badges?fileIds=${firstId}`).then(r => r.json()).then(body => body.items[firstId].hasUnread)).toBe(false)
		await page.getByRole('button', { name: /^Feedback/ }).click()
		await add(firstId)
		// Guests receive changes through the existing eight-second fallback.
		await expect(page.locator('.comment-list > li')).toHaveCount(11, { timeout: 12_000 })
		await expect.poll(async () => reviewer.request.get(`${endpoint}/collaboration/comment-badges?fileIds=${firstId}`).then(r => r.json()).then(body => body.items[firstId].hasUnread)).toBe(false)
		await add(firstId, true)
		await page.getByRole('tab', { name: 'On a spot', exact: true }).click()
		const newThread = page.locator('.pin-thread-list').getByRole('button', { name: 'Open note 2', exact: true })
		await expect(newThread).toBeVisible({ timeout: 12_000 })
		expect((await reviewer.request.get(`${endpoint}/collaboration/comment-badges?fileIds=${firstId}`).then(r => r.json())).items[firstId].hasUnread).toBe(true)
		await newThread.click()
		await expect.poll(async () => reviewer.request.get(`${endpoint}/collaboration/comment-badges?fileIds=${firstId}`).then(r => r.json()).then(body => body.items[firstId].hasUnread)).toBe(false)
		await page.getByRole('button', { name: 'Close feedback', exact: true }).click()
		await page.getByRole('button', { name: 'Close', exact: true }).click()
		await expect(photo.locator('.comment-badge')).not.toHaveClass(/comment-badge--unread/)
		const unchanged = await owner.get(`${api}/${galleryId}/comment-badges?fileIds=${firstId},${albumId}`).then(r => r.json())
		expect(unchanged.items[firstId].hasUnread).toBe(true)
		expect(unchanged.items[albumId]).toEqual({ count: 2, hasUnread: true })
		await page.goto(`/s/${token}`)
		await expect(folder.locator('.comment-badge')).toHaveClass(/comment-badge--unread/)
		await page.setViewportSize({ width: 390, height: 844 })
		await page.screenshot({ path: testInfo.outputPath('folder-comments-mobile.png') })
		expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1)
		await folder.getByRole('button').click()
		const back = page.locator('.public-gallery__back')
		await expect(back).toBeVisible()
		await expect(page.locator('.public-gallery__summary')).toContainText('Album')
		await page.screenshot({ path: testInfo.outputPath('folder-back-mobile.png') })
		await back.click()
		await expect(folder).toBeVisible()
		const authorSummary = await author.get(`${endpoint}/collaboration/comment-badges?fileIds=${firstId}`).then(r => r.json())
		expect(authorSummary.items[firstId]).toEqual({ count: 13, hasUnread: false })
		// Opening the owner viewer acknowledges that account, without adding write controls.
		const ownerPage = await reviewer.newPage()
		await ownerPage.goto('/login')
		await ownerPage.getByRole('textbox', { name: /Account name/ }).fill('admin')
		await ownerPage.getByRole('textbox', { name: 'Password' }).fill('admin')
		await ownerPage.getByRole('button', { name: 'Log in', exact: true }).click()
		await ownerPage.waitForURL(url => !url.pathname.endsWith('/login'))
		const wizard = ownerPage.locator('#firstrunwizard')
		if (await wizard.isVisible()) await wizard.getByRole('button', { name: /Close/ }).click()
		await ownerPage.goto(`/apps/proofing_gallery/#gallery/${galleryId}/photos`)
		await ownerPage.locator('.file-card').filter({ hasText: 'Album' }).locator('.comment-badge').click()
		const ownerThumbnail = ownerPage.getByRole('button', { name: 'Open a.jpg', exact: true })
		await ownerThumbnail.evaluate(async element => {
			const cell = element.closest('.virtual-media__cell')!
			// Record geometry after the existing grid resize transition finishes.
			for (;;) {
				const animations = cell.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running')
				if (animations.length === 0) break
				await Promise.allSettled(animations.map(animation => animation.finished))
			}
		})
		const beforeOpening = await ownerThumbnail.boundingBox()
		await ownerThumbnail.locator('.comment-badge').click()
		await expect(ownerPage.locator('.lightbox-shell')).toBeVisible()
		await expect(ownerPage.getByRole('button', { name: 'Feedback, 13', exact: true })).toBeVisible()
		const viewerBounds = await ownerPage.locator('.lightbox-shell').boundingBox()
		expect(viewerBounds?.x).toBe(0)
		expect(viewerBounds?.y).toBe(0)
		await expect.poll(async () => owner.get(`${api}/${galleryId}/comment-badges?fileIds=${firstId}`).then(r => r.json()).then(body => body.items[firstId].hasUnread)).toBe(false)
		await ownerPage.getByRole('button', { name: /^Feedback/ }).click()
		await expect(ownerPage.locator('.comment-list > li')).toHaveCount(11)
		await expect(ownerPage.locator('.comment-list > li').first()).toBeVisible()
		await expect(ownerPage.locator('.comment-form')).toHaveCount(0)
		await ownerPage.getByRole('tab', { name: 'On a spot', exact: true }).click()
		await ownerPage.locator('.pin-thread-list').getByRole('button', { name: 'Open note 1', exact: true }).click()
		await expect(ownerPage.getByText('Please review this pinned detail.', { exact: true })).toBeVisible()
		await expect(ownerPage.getByRole('button', { name: 'Mark a spot', exact: true })).toHaveCount(0)
		await expect(ownerPage.locator('.annotation-reply-form')).toHaveCount(0)
		await ownerPage.screenshot({ path: testInfo.outputPath('owner-comments.png') })
		await ownerPage.getByRole('button', { name: 'Close feedback', exact: true }).click()
		await ownerPage.keyboard.press('Escape')
		await expect(ownerThumbnail).toBeVisible()
		expect(await ownerThumbnail.boundingBox()).toEqual(beforeOpening)
		await ownerPage.screenshot({ path: testInfo.outputPath('owner-thumbnail-comments.png') })
	} finally {
		if (galleryId) {
			await owner.delete(`${api}/${galleryId}/publish?format=json`)
			await owner.delete(`${api}/${galleryId}?format=json`)
		}
		await owner.delete(dav)
		await reviewer.close(); await author.dispose(); await owner.dispose()
	}
})
