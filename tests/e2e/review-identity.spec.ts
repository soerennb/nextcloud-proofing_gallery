import { readFile } from 'node:fs/promises'
import type { APIRequestContext } from '@playwright/test'
import { expect, request as requests, test } from '@playwright/test'

const adminHeaders = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const point = { x: 5000, y: 5000, width: 800, height: 800 }
type Comment = { id: number; threadId: number; body: string; mine: boolean; deletedAt: number | null; annotations: typeof point[] }

test('accounts and guests retain thread ownership, private feedback and export boundaries', async ({ baseURL, browser }) => {
	test.setTimeout(120_000)
	const owner = await requests.newContext({ baseURL, extraHTTPHeaders: adminHeaders })
	const guests = await Promise.all([requests.newContext({ baseURL }), requests.newContext({ baseURL })])
	const users = [`pr71-a-${Date.now()}`, `pr71-b-${Date.now()}`]
	const accounts: APIRequestContext[] = []
	const contexts = []
	const galleryIds: number[] = []
	const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
	const settingsApi = '/ocs/v2.php/apps/proofing_gallery/api/v1/admin/settings?format=json'
	const originalSettings = await owner.get(settingsApi).then(r => r.json())
	try {
		expect((await owner.put(settingsApi, { data: { instanceSettings: { features: { guestRatings: true } } } })).ok()).toBe(true)
		for (const userid of users) {
			const response = await owner.post('/ocs/v2.php/cloud/users?format=json', { form: { userid, displayName: 'Same reviewer name', password: 'Integration-test-71!long' } })
			expect((await response.json()).ocs.meta.statuscode).toBe(200)
			const context = await browser.newContext({ baseURL })
			contexts.push(context)
			const page = await context.newPage()
			await page.goto(`${baseURL}/login`)
			await page.getByRole('textbox', { name: /Account name/ }).fill(userid)
			await page.getByRole('textbox', { name: 'Password' }).fill('Integration-test-71!long')
			await page.getByRole('button', { name: 'Log in', exact: true }).click()
			await page.waitForURL(url => !url.pathname.endsWith('/login'))
			accounts.push(context.request)
		}
		const stable = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
		const endpoints: string[] = []
		for (const visibility of ['collaborative', 'private']) {
			const created = await owner.post(`${api}?format=json`, { data: { folderId: stable.folderId, title: `PR71 ${visibility}`, settings: { mode: 'collaboration', review: { visibility, comments: true, annotations: true, likes: true, selections: true, ratings: true, pick: true } } } })
			expect(created.ok()).toBe(true)
			const gallery = await created.json() as { id: number }
			galleryIds.push(gallery.id)
			const published = await owner.post(`${api}/${gallery.id}/publish?format=json`, { data: { allowDownloads: true } })
			expect(published.ok()).toBe(true)
			const token = (await published.json()).gallery.shareToken as string
			endpoints.push(`/index.php/apps/proofing_gallery/public/${token}`)
		}
		const [shared, privateGallery] = endpoints
		const files = (await accounts[0].get(`${shared}/gallery`).then(r => r.json())).items as Array<{ id: number; name: string }>
		const fileId = files.find(file => file.name === 'proof.png')!.id
		const actors = [...accounts, ...guests]
		const nonce = async (actor: APIRequestContext, endpoint: string, index: number) => {
			const response = await actor.post(`${endpoint}/session`, { data: { displayName: 'Same reviewer name' } })
			expect(response.status()).toBe(index < 2 ? 200 : 201)
			const session = await response.json()
			expect(session.guest.kind).toBe(index < 2 ? 'user' : 'guest')
			return { 'X-Proofing-Nonce': session.nonce as string }
		}
		const headers = await Promise.all(actors.map((actor, i) => nonce(actor, shared, i)))
		const add = async (actorIndex: number, body: string, parentId?: number, endpoint = shared, requestHeaders = headers[actorIndex]) => {
			const response = await actors[actorIndex].post(`${endpoint}/collaboration/media/${fileId}/comments`, { headers: requestHeaders, data: { body, annotation: parentId === undefined ? point : { ...point, x: 1 }, parentId } })
			expect(response.status(), await response.text()).toBe(201)
			return (await response.json()).id as number
		}
		const root = await add(0, 'Account root')
		const coincident = await add(0, 'Independent coincident pin')
		const reply = await add(1, 'Other account reply', root)
		const guestRoot = await add(2, 'Historical guest pin')
		const guestReply = await add(3, 'Other guest reply', guestRoot)
		const read = async (actorIndex: number, endpoint = shared) => actors[actorIndex].get(`${endpoint}/collaboration?fileIds=${fileId}`).then(r => r.json()) as Promise<{ comments: Comment[]; ratings: Array<{ rating: number }>; cursor: number; reset?: boolean; events?: Array<{ type: string; payload: Record<string, unknown> }> }>
		const sharedState = await read(0)
		expect(sharedState.comments.find(c => c.id === coincident)?.threadId).toBe(coincident)
		expect(sharedState.comments.find(c => c.id === reply)).toMatchObject({ threadId: root, mine: false, annotations: [point] })
		expect(sharedState.comments.find(c => c.id === guestRoot)?.mine).toBe(false)
		for (const method of ['put', 'delete'] as const) {
			const response = await accounts[1][method](`${shared}/collaboration/comments/${root}`, { headers: headers[1], data: { body: 'Stolen' } })
			expect(response.ok()).toBe(false)
		}
		const invalidParent = await accounts[0].post(`${shared}/collaboration/media/${fileId}/comments`, { headers: headers[0], data: { body: 'Nested reply', parentId: reply } })
		expect(invalidParent.status()).toBe(422)
		expect((await accounts[0].post(`${shared}/collaboration/media/${fileId}/like`, { headers: { 'X-Proofing-Nonce': 'forged' } })).status()).toBe(403)
		expect((await accounts[0].delete(`${shared}/collaboration/comments/${root}`, { headers: headers[0] })).ok()).toBe(true)
		expect((await read(1)).comments.find(c => c.id === root)).toMatchObject({ body: '', deletedAt: expect.any(Number) })
		await add(1, 'Reply after root deletion', root)
		const privateHeaders = await Promise.all(actors.map((actor, i) => nonce(actor, privateGallery, i)))
		const privateRoots = await Promise.all(actors.map((_, i) => add(i, `Private ${i}`, undefined, privateGallery, privateHeaders[i])))
		for (let i = 0; i < actors.length; i++) {
			expect((await read(i, privateGallery)).comments.map(c => c.id)).toEqual([privateRoots[i]])
			const denied = await actors[i].post(`${privateGallery}/collaboration/media/${fileId}/comments`, { headers: privateHeaders[i], data: { body: 'Private intrusion', parentId: privateRoots[(i + 1) % actors.length] } })
			expect(denied.status()).toBe(422)
			const crossGallery = await actors[i].post(`${privateGallery}/collaboration/media/${fileId}/comments`, { headers: privateHeaders[i], data: { body: 'Cross gallery', parentId: root } })
			expect(crossGallery.status()).toBe(422)
			const rating = await actors[i].put(`${privateGallery}/collaboration/media/${fileId}/rating`, { headers: privateHeaders[i], data: { rating: i + 1, pick: 'pick' } })
			expect(rating.ok(), await rating.text()).toBe(true)
		}
		for (let i = 0; i < actors.length; i++) expect((await read(i, privateGallery)).ratings.map(r => r.rating)).toEqual([i + 1])
		const selection = await accounts[0].post(`${privateGallery}/collaboration/selections`, { headers: privateHeaders[0], data: { name: 'Private selection', fileIds: [fileId] } }).then(r => r.json())
		const guestSelection = await guests[0].post(`${privateGallery}/collaboration/selections`, { headers: privateHeaders[2], data: { name: 'Guest selection', fileIds: [fileId] } }).then(r => r.json())
		for (const [client, path, expected] of [
			[accounts[0], `${privateGallery}/collaboration/selections/${selection.id}`, '"proof.png","1","pick"'],
			[guests[0], `${privateGallery}/collaboration/selections/${guestSelection.id}`, '"proof.png","3","pick"'],
			[owner, `${api}/${galleryIds[1]}/selections/${selection.id}`, '"proof.png","Private selection"'],
		] as const) {
			for (const format of ['csv', 'preview', 'plain', 'search']) {
				const response = await client.get(`${path}/export?format=${format}&fields=filename,rating,pick,selection`)
				expect(response.ok(), await response.text()).toBe(true)
				if (format === 'csv' || format === 'preview') {
					expect((await response.body()).subarray(0, 3)).toEqual(Buffer.from([239, 187, 191]))
					expect((await response.text()).trim().split('\r\n')[1]).toBe(expected)
					expect(response.headers()['content-disposition']).toContain(format === 'preview' ? '-preview.csv' : '.csv')
				} else expect(await response.text()).toBe(format === 'plain' ? 'proof.png\n' : 'name:"proof.png"')
			}
		}
		for (const id of [selection.id, guestSelection.id]) {
			expect((await accounts[1].get(`${privateGallery}/collaboration/selections/${id}/export?format=csv`)).status()).toBe(404)
		}
		const linksApi = `${api}/${galleryIds[1]}/public-links`
		const link = (await owner.get(`${linksApi}?format=json`).then(r => r.json())).items[0]
		expect((await owner.put(`${linksApi}/${link.id}?format=json`, { data: { name: link.name, policy: link.policy, reviewEnabled: true, reviewSelectionMinimum: 1, reviewSelectionMaximum: 1 } })).ok()).toBe(true)
		expect((await accounts[0].get(`${privateGallery}/review`).then(r => r.json())).progress).toMatchObject({ count: 1, status: 'open' })
		expect((await accounts[1].get(`${privateGallery}/review`).then(r => r.json())).progress).toBeNull()
		const submitted = await accounts[0].post(`${privateGallery}/review/submit`, { headers: privateHeaders[0] })
		expect(submitted.ok(), await submitted.text()).toBe(true)
		expect((await submitted.json()).progress).toEqual({ count: 1, status: 'submitted' })
		const approved = await owner.post(`${linksApi}/${link.id}/review/approve?format=json`).then(r => r.json())
		expect(approved.items.find((item: { linkId: number }) => item.linkId === link.id).current.submittedBy).toBe('Same reviewer name')
		expect((await accounts[0].get(`${privateGallery}/review`).then(r => r.json())).current).not.toHaveProperty('submittedBy')
		// The real user-deletion event exercises cleanup and live cursor invalidation.
		const beforeAccountErasure = await read(1)
		expect((await owner.delete(`/ocs/v2.php/cloud/users/${users[0]}?format=json`).then(r => r.json())).ocs.meta.statuscode).toBe(200)
		const accountDelta = await actors[1].get(`${shared}/collaboration?cursor=${beforeAccountErasure.cursor}&fileIds=${fileId}`).then(r => r.json()) as { reset?: boolean; events?: Array<{ type: string; payload: Record<string, unknown> }> }
		expect(accountDelta.reset).toBe(true)
		expect(accountDelta.events?.find(event => event.type === 'collaboration.reset')?.payload).toEqual({ reason: 'privacy_erasure' })
		const remaining = (await read(1)).comments
		expect(remaining.find(c => c.id === root)).toMatchObject({ body: '', deletedAt: expect.any(Number) })
		expect(remaining.some(c => c.id === coincident)).toBe(false)
		expect(remaining.some(c => c.id === reply)).toBe(true)
		expect(remaining.some(c => c.id === guestRoot)).toBe(true)
		expect(remaining.some(c => c.id === guestReply)).toBe(true)
		const beforeGuestErasure = await read(1)
		expect((await guests[0].delete(`${shared}/privacy`, { headers: headers[2] })).status()).toBe(204)
		const guestDelta = await actors[1].get(`${shared}/collaboration?cursor=${beforeGuestErasure.cursor}&fileIds=${fileId}`).then(r => r.json()) as { reset?: boolean }
		expect(guestDelta.reset).toBe(true)
		const afterGuestDeletion = (await read(1)).comments
		expect(afterGuestDeletion.find(c => c.id === guestRoot)).toMatchObject({ body: '', deletedAt: expect.any(Number) })
		expect(afterGuestDeletion.find(c => c.id === guestReply)?.threadId).toBe(guestRoot)
		await add(3, 'Reply after guest erasure', guestRoot)
	} finally {
		await owner.put(settingsApi, { data: { instanceSettings: { features: originalSettings.instanceSettings.features } } })
		for (const id of galleryIds) await owner.delete(`${api}/${id}?format=json`)
		for (const user of users) await owner.delete(`/ocs/v2.php/cloud/users/${user}?format=json`)
		await Promise.all([...guests, owner].map(actor => actor.dispose()))
		await Promise.all(contexts.map(context => context.close()))
	}
})

test('review decisions stay bound to the submitted photos when another guest saves a draft', async ({ baseURL, page }) => {
	test.setTimeout(120_000)
	const owner = await requests.newContext({ baseURL, extraHTTPHeaders: adminHeaders })
	const guests = await Promise.all([requests.newContext({ baseURL }), requests.newContext({ baseURL })])
	const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
	const { largeFolderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
	let gallery = ''
	try {
		const created = await owner.post(`${api}?format=json`, { data: { folderId: largeFolderId, title: 'E2E review binding', settings: { mode: 'collaboration', review: { selections: true } } } })
		expect(created.ok(), await created.text()).toBe(true)
		const { id } = await created.json()
		gallery = `${api}/${id}`
		const published = await owner.post(`${gallery}/publish?format=json`, { data: { allowDownloads: true } })
		const endpoint = `/index.php/apps/proofing_gallery/public/${(await published.json()).gallery.shareToken}`
		const link = (await owner.get(`${gallery}/public-links?format=json`).then(r => r.json())).items[0]
		const linkUrl = `${gallery}/public-links/${link.id}`
		expect((await owner.put(`${linkUrl}?format=json`, { data: { name: link.name, policy: link.policy, reviewEnabled: true, reviewDueDate: '2000-01-01', reviewSelectionMaximum: 12 } })).ok()).toBe(true)
		const files = (await guests[0].get(`${endpoint}/gallery`).then(r => r.json())).items.map((item: { id: number }) => item.id)
		expect(files.length).toBeGreaterThanOrEqual(17)
		const headers = await Promise.all(guests.map(async (guest, i) => {
			const session = await guest.post(`${endpoint}/session`, { data: { displayName: `Reviewer ${i}` } })
			return { 'X-Proofing-Nonce': (await session.json()).nonce as string }
		}))
		const save = async (i: number, fileIds: number[]) => {
			const result = await guests[i].post(`${endpoint}/collaboration/selections`, { headers: headers[i], data: { name: `Draft ${i}`, fileIds } })
			expect(result.status(), await result.text()).toBe(201)
			return (await result.json()).id as string
		}
		const submit = (i: number) => guests[i].post(`${endpoint}/review/submit`, { headers: headers[i] })
		const overview = async (action?: string) => {
			const result = action ? await owner.post(`${linkUrl}/review/${action}?format=json`) : await owner.get(`${gallery}/reviews?format=json`)
			expect(result.ok(), await result.text()).toBe(true)
			return (await result.json()).items.find((item: { linkId: number }) => item.linkId === link.id)
		}
		const oversized = await guests[0].post(`${endpoint}/collaboration/selections`, { headers: headers[0], data: { name: 'Too many', fileIds: files.slice(0, 13) } })
		expect(oversized.status(), await oversized.text()).toBe(422)
		const older = await save(0, files.slice(0, 2))
		const newest = await save(0, files.slice(0, 12))
		const rename = await owner.put(`${gallery}/selections/${older}?format=json`, { data: { name: 'Earlier draft' } })
		expect(rename.ok(), await rename.text()).toBe(true)
		expect((await overview()).progress.selectionId).toBe(newest)
		expect((await submit(0)).ok()).toBe(true)
		await save(1, files.slice(12, 17))
		const submitted = await overview()
		expect(submitted.progress).toMatchObject({ count: 12, status: 'submitted', fileIds: files.slice(0, 6) })
		const selectionUrl = `${gallery}/selections/${submitted.progress.selectionId}?format=json`
		expect((await owner.put(selectionUrl, { data: { name: 'New title' } })).ok()).toBe(true)
		expect((await owner.put(selectionUrl, { data: { name: 'Legacy rename', status: 'submitted' } })).ok()).toBe(true)
		for (const status of ['completed', 'open']) {
			expect((await owner.put(selectionUrl, { data: { name: 'Stale title', status } })).status()).toBe(422)
		}
		expect((await owner.delete(selectionUrl)).status()).toBe(422)
		expect((await overview()).current.submittedAt).toBe(submitted.current.submittedAt)
		await page.goto('/apps/proofing_gallery/')
		await page.getByRole('textbox', { name: /Account name/ }).fill('admin')
		await page.getByRole('textbox', { name: 'Password' }).fill('admin')
		await page.getByRole('button', { name: 'Log in', exact: true }).click()
		await expect(page.getByRole('heading', { name: 'Galleries', level: 1 })).toBeVisible()
		await page.goto(`/apps/proofing_gallery/#gallery/${id}/review`)
		const round = page.locator(`[data-review-link-id="${link.id}"]`)
		const card = page.locator('.selection-card__head').filter({ hasText: 'Legacy rename' })
		await expect(card).toBeVisible()
		await expect(card.getByRole('button', { name: 'Mark selection completed' })).toHaveCount(0)
		await expect(round).toContainText('Reviewer 0')
		await expect(round).toContainText('Submitted late')
		await expect(round).toContainText('12 photos')
		await expect(round.locator('.review-round__photos button')).toHaveCount(6)
		await expect(round.getByRole('button', { name: 'Approve', exact: true })).toBeVisible()
		// Simulate the API response for unresolved pre-migration submissions.
		await page.route(`**/galleries/${id}/reviews*`, async route => {
			const response = await route.fetch()
			const data = await response.json()
			for (const item of data.items) item.progress = null
			await route.fulfill({ response, json: data })
		})
		await page.reload()
		await expect(round).toContainText('The submitted photos could not be identified')
		await expect(round.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0)
		await page.setViewportSize({ width: 390, height: 844 })
		await expect(round).toBeVisible()
		expect(await round.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1)
		await page.goto('about:blank')
		expect((await overview('approve')).progress).toMatchObject({ count: 12, status: 'completed' })
		expect((await owner.put(selectionUrl, { data: { status: 'open' } })).status()).toBe(422)
		expect((await owner.delete(selectionUrl)).status()).toBe(422)
		expect((await overview('reopen')).current.status).toBe('awaiting_feedback')
		const results = await Promise.all([submit(0), submit(1)])
		expect(results.map(r => r.status()).sort()).toEqual([200, 409])
		const winner = results.findIndex(r => r.ok())
		const previous = (await overview()).progress
		expect(previous.count).toBe(winner === 0 ? 12 : 5)
		await overview('request-changes')
		expect((await submit(1 - winner)).ok()).toBe(true)
		const stale = await owner.post(`${linkUrl}/review/approve?format=json`, { data: { expectedSelection: previous.selectionId } })
		expect(stale.status()).toBe(409)
		expect((await overview('approve')).progress.count).toBe(winner === 0 ? 5 : 12)
	} finally {
		if (gallery) await owner.delete(`${gallery}?format=json`)
		await Promise.all([...guests, owner].map(actor => actor.dispose()))
	}
})

test('selection filters count the entire link and page submissions ahead of newer drafts', async ({ baseURL, page }) => {
	test.setTimeout(240_000)
	const owner = await requests.newContext({ baseURL, extraHTTPHeaders: adminHeaders })
	const guests = await Promise.all([requests.newContext({ baseURL }), requests.newContext({ baseURL })])
	const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
	const { folderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8'))
	let gallery = ''
	try {
		const created = await owner.post(`${api}?format=json`, { data: { folderId, title: 'E2E selection pages', settings: { mode: 'collaboration', review: { selections: true } } } })
		const { id } = await created.json()
		gallery = `${api}/${id}`
		const published = await owner.post(`${gallery}/publish?format=json`, { data: { allowDownloads: true } })
		const endpoint = `/index.php/apps/proofing_gallery/public/${(await published.json()).gallery.shareToken}`
		const link = (await owner.get(`${gallery}/public-links?format=json`).then(r => r.json())).items[0]
		expect((await owner.put(`${gallery}/public-links/${link.id}?format=json`, { data: { name: link.name, policy: link.policy, reviewEnabled: true } })).ok()).toBe(true)
		const fileId = (await guests[0].get(`${endpoint}/gallery`).then(r => r.json())).items[0].id
		const headers = await Promise.all(guests.map(async (guest, i) => {
			const session = await guest.post(`${endpoint}/session`, { data: { displayName: `Guest ${i}` } })
			return { 'X-Proofing-Nonce': (await session.json()).nonce as string }
		}))
		const save = async (i: number, name: string) => {
			const result = await guests[i].post(`${endpoint}/collaboration/selections`, { headers: headers[i], data: { name, fileIds: [fileId] } })
			expect(result.status(), await result.text()).toBe(201)
			return (await result.json()).id as string
		}
		const first = await save(0, 'First submitted')
		expect((await guests[0].post(`${endpoint}/review/submit`, { headers: headers[0] })).ok()).toBe(true)
		const drafts: string[] = []
		for (let i = 0; i < 50; i++) drafts.push(await save(1, `Draft ${i}`))
		const done: string[] = []
		for (let i = 0; i < 50; i++) done.push(await save(1, `Completed ${i}`))
		for (const key of done) {
			const result = await owner.put(`${gallery}/selections/${key}?format=json`, { data: { status: 'completed' } })
			expect(result.ok(), await result.text()).toBe(true)
		}
		const url = `${gallery.replace('/v1/', '/v2/')}/selections?format=json`
		const open = `${url}&filter=open&linkId=${link.id}`
		const list = await owner.get(open).then(r => r.json())
		expect(list).toMatchObject({ total: 51, counts: { open: 51, completed: 50, all: 101 } })
		expect(list.items).toHaveLength(50)
		const last = await owner.get(`${open}&cursor=${list.nextCursor}`).then(r => r.json())
		expect(last.nextCursor).toBeNull()
		expect([...list.items, ...last.items].map(item => item.id)).toEqual([first, ...drafts.reverse()])
		const boundary = await owner.get(`${open}&limit=1`).then(r => r.json())
		expect((await owner.get(`${open}&cursor=${boundary.nextCursor}`).then(r => r.json())).items[0].id).toBe(drafts[0])
		for (const filter of ['filter=open', `filter=completed&linkId=${link.id}`, 'filter=bad']) {
			expect((await owner.get(`${url}&${filter}&cursor=${list.nextCursor}`)).status()).toBe(422)
		}
		expect(await owner.get(`${url}&linkId=${link.id + 1}&filter=open`).then(r => r.json())).toMatchObject({ total: 0, items: [], counts: { all: 0 } })
		await page.goto('/apps/proofing_gallery/')
		await page.getByRole('textbox', { name: /Account name/ }).fill('admin')
		await page.getByRole('textbox', { name: 'Password' }).fill('admin')
		await page.getByRole('button', { name: 'Log in', exact: true }).click()
		await expect(page.getByRole('heading', { name: 'Galleries', level: 1 })).toBeVisible()
		await page.goto(`/apps/proofing_gallery/#gallery/${id}/review`)
		const manager = page.locator('.selection-manager')
		await expect(manager.locator('h3').first()).toHaveText('First submitted')
		await manager.getByRole('button', { name: 'Load more' }).click()
		await expect(manager.locator('h3')).toHaveCount(51)
		await manager.getByRole('button', { name: 'Completed 50', exact: true }).click()
		await expect(manager.locator('h3').first()).toHaveText('Completed 49')
		await expect(manager.locator('h3')).toHaveCount(50)
	} finally {
		if (gallery) await owner.delete(`${gallery}?format=json`)
		await Promise.all([...guests, owner].map(actor => actor.dispose()))
	}
})
