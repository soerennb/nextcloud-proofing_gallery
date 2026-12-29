import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import type { APIRequestContext, APIResponse } from '@playwright/test'
import { expect, test } from '@playwright/test'
import type { Gallery, GalleryPublicLink } from '../../src/types.ts'

const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
const sharesApi = '/ocs/v2.php/apps/files_sharing/api/v1/shares?format=json'
const usersApi = '/ocs/v2.php/cloud/users'
const as = (user: string, password: string) => ({ Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`, 'OCS-APIRequest': 'true' })
const admin = as('admin', 'admin')
const publicApp = (token: string) => `/index.php/apps/proofing_gallery/public/${token}`
const tokenOf = (url: string) => new URL(url).pathname.split('/').at(-1)!

async function checked<T>(response: APIResponse, status = 200): Promise<T> {
	expect(response.status(), await response.text()).toBe(status)
	return response.json() as Promise<T>
}

async function makeFolder(request: APIRequestContext, user: string, headers: Record<string, string>, path: string): Promise<void> {
	expect((await request.fetch(`/remote.php/dav/files/${user}/${path}`, { method: 'MKCOL', headers })).status()).toBe(201)
}

async function upload(request: APIRequestContext, user: string, headers: Record<string, string>, path: string, fixture: string): Promise<void> {
	const response = await request.put(`/remote.php/dav/files/${user}/${path}`, { headers, data: await readFile(`tests/e2e/fixtures/${fixture}`) })
	expect(response.status()).toBeLessThan(300)
}

async function fileId(request: APIRequestContext, user: string, headers: Record<string, string>, path: string): Promise<number> {
	const response = await request.fetch(`/remote.php/dav/files/${user}/${path}`, {
		method: 'PROPFIND', headers: { ...headers, Depth: '0', 'Content-Type': 'application/xml' },
		data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>',
	})
	return Number(/<oc:fileid>(\d+)</.exec(await response.text())![1])
}

test('links without download permission keep originals, artwork and other clients private', async ({ baseURL, playwright, request }) => {
	const root = `e2e-delivery-${randomUUID().slice(0, 8)}`
	const guest = await playwright.request.newContext({ baseURL })
	const stranger = await playwright.request.newContext({ baseURL })
	let id: number | null = null
	try {
		await makeFolder(request, 'admin', admin, root)
		for (const folder of ['a', 'b']) await makeFolder(request, 'admin', admin, `${root}/${folder}`)
		await upload(request, 'admin', admin, `${root}/a/one.jpg`, 'kiosk.jpg')
		await upload(request, 'admin', admin, `${root}/a/clip.mp4`, 'count-video.mp4')
		await upload(request, 'admin', admin, `${root}/b/two.jpg`, 'kiosk.jpg')
		const [folder, one, clip, two] = await Promise.all(['', '/a/one.jpg', '/a/clip.mp4', '/b/two.jpg'].map(path => fileId(request, 'admin', admin, root + path)))
		const gallery = await checked<Gallery>(await request.post(`${api}?format=json`, { headers: admin, data: {
			folderId: folder, title: root, settings: { publicLocale: 'en', mode: 'collaboration', presentation: { watermarkText: 'PROOF', heroSource: 'custom', heroFileId: one, story: { sections: [{ id: 'a', title: 'For everyone', body: '', style: 'full', mediaIds: [one] }, { id: 'b', title: 'Only for B', body: 'Private words', style: 'full', mediaIds: [two] }] } }, review: { visibility: 'collaborative' } },
		} }), 201)
		id = gallery.id
		await checked(await request.post(`${api}/${id}/publish?format=json`, { headers: admin, data: { downloadScope: 'none' } }))
		const { items } = await checked<{ items: GalleryPublicLink[] }>(await request.get(`${api}/${id}/public-links?format=json`, { headers: admin }))
		const app = publicApp(tokenOf(items.find(link => link.primary)!.url))

		// A video original is a download, with or without a finished web version.
		const stream = await guest.get(`${app}/media/${clip}/stream`)
		expect([202, 403]).toContain(stream.status())
		expect((await stream.body()).length).toBe(0)

		const hero = await guest.get(`${app}/asset/hero?x=2400&y=2400&mode=fit`)
		const preview = await guest.get(`${app}/media/${one}/preview?x=2400&y=2400&mode=fit`)
		expect(hero.status()).toBe(200)
		expect((await hero.body()).equals(await preview.body()), 'the cover carries the watermark of the previews').toBe(true)

		const { nonce } = await checked<{ nonce: string }>(await guest.post(`${app}/session`, { data: { displayName: 'First client' } }), 201)
		const saved = await guest.post(`${app}/collaboration/selections`, { headers: { 'X-Proofing-Nonce': nonce }, data: { name: '=1+1', message: 'For the first client', fileIds: [one, two] } })
		expect(saved.ok(), await saved.text()).toBe(true)
		const link = await checked<GalleryPublicLink>(await request.post(`${api}/${id}/public-links?format=json`, { headers: admin, data: { name: 'Second client', startPath: 'b', policy: {}, allowedRoots: [] } }), 201)
		const other = await checked<{ selections: unknown[] }>(await stranger.get(`${publicApp(tokenOf(link.url))}/collaboration?fileIds=${two}`))
		expect(other.selections).toEqual([])

		// Story texts belong to their photos: a link without the photos does not show the words either.
		const listing = await (await stranger.get(`${publicApp(tokenOf(link.url))}/gallery`)).text()
		expect(listing).toContain('Only for B')
		expect(listing).not.toContain('For everyone')

		const selections = await checked<{ items: Array<{ id: string }> }>(await request.get(`${api}/${id}/selections?format=json`, { headers: admin }))
		const csv = await (await request.get(`${api}/${id}/selections/${selections.items[0]!.id}/export?format=csv&fields=filename,selection`, { headers: admin })).text()
		expect(csv).toContain('"\'=1+1"')
	} finally {
		await Promise.all([guest.dispose(), stranger.dispose()])
		if (id !== null) {
			await request.delete(`${api}/${id}/publish?format=json`, { headers: admin })
			await request.delete(`${api}/${id}?format=json`, { headers: admin })
		}
		await request.delete(`/remote.php/dav/files/admin/${root}`, { headers: admin })
	}
})

test('galleries keep the limits of folders received from other users', async ({ baseURL, playwright, request }) => {
	const suffix = randomUUID().slice(0, 8)
	const password = `E2e-${randomUUID()}`
	const [giver, receiver] = [`e2e-giver-${suffix}`, `e2e-receiver-${suffix}`]
	const [from, to] = [as(giver, password), as(receiver, password)]
	// One context per person: a shared one would keep the first session cookie.
	const [give, receive, anonymous] = await Promise.all([1, 2, 3].map(() => playwright.request.newContext({ baseURL })))
	try {
		for (const userid of [giver, receiver]) await checked(await request.post(`${usersApi}?format=json`, { headers: admin, data: { userid, password } }))
		for (const [name, permissions, attributes] of [
			['no-reshare', 1, undefined],
			['view-only', 17, JSON.stringify([{ scope: 'permissions', key: 'download', value: false }])],
		] as const) {
			await makeFolder(give, giver, from, name)
			await upload(give, giver, from, `${name}/photo.jpg`, 'kiosk.jpg')
			await checked(await give.post(sharesApi, { headers: from, data: { path: `/${name}`, shareType: 0, shareWith: receiver, permissions, attributes } }))
			// One after the other: the first request of a new user sets up their files.
			const folderId = await fileId(receive, receiver, to, name)
			const photo = await fileId(receive, receiver, to, `${name}/photo.jpg`)
			const source = await checked<Gallery>(await receive.post(`${api}?format=json`, { headers: to, data: { folderId, title: name } }), 201)
			const direct = await receive.post(`${api}/${source.id}/publish?format=json`, { headers: to, data: { downloadScope: 'all' } })
			if (name === 'no-reshare') {
				expect(direct.status()).toBe(422)
			} else {
				const { url } = await checked<{ url: string }>(direct)
				expect((await anonymous.get(`${publicApp(tokenOf(url))}/media/${photo}/preview`)).status()).toBe(200)
				expect((await anonymous.get(`${publicApp(tokenOf(url))}/media/${photo}/download`)).status()).toBe(403)
			}

			const collection = await checked<Gallery>(await receive.post(`${api}?format=json`, { headers: to, data: { title: `${name} collection`, sourceType: 'collection' } }), 201)
			const filled = await receive.put(`${api}/${collection.id}/collection?format=json`, { headers: to, data: { revision: collection.revision, items: [{ sourceGalleryId: source.id, fileId: photo }] } })
			if (name === 'no-reshare') {
				expect(filled.status()).toBeGreaterThanOrEqual(400)
				continue
			}
			expect(filled.ok(), await filled.text()).toBe(true)
			const { url } = await checked<{ url: string }>(await receive.post(`${api}/${collection.id}/publish?format=json`, { headers: to, data: { downloadScope: 'all' } }))
			expect((await anonymous.get(`${publicApp(tokenOf(url))}/media/${photo}/download`)).status()).toBe(403)
			// The title of the source gallery is internal and must not reach the clients of the collection.
			const listing = await (await anonymous.get(`${publicApp(tokenOf(url))}/gallery`)).text()
			expect(listing).toContain(String(photo))
			expect(listing).not.toContain('sourceGalleryTitle')
		}

		// A folder without the reshare right stays closed inside a link limited to several folders, too.
		for (const path of ['studio', 'studio/own']) await makeFolder(receive, receiver, to, path)
		await upload(receive, receiver, to, 'studio/own/mine.jpg', 'kiosk.jpg')
		const studio = await checked<Gallery>(await receive.post(`${api}?format=json`, { headers: to, data: { folderId: await fileId(receive, receiver, to, 'studio'), title: 'studio' } }), 201)
		await checked(await receive.post(`${api}/${studio.id}/publish?format=json`, { headers: to, data: { downloadScope: 'all' } }))
		const links = await checked<{ items: GalleryPublicLink[] }>(await receive.get(`${api}/${studio.id}/public-links?format=json`, { headers: to }))
		const primary = links.items.find(link => link.primary)!
		await checked(await receive.put(`${api}/${studio.id}/public-links/${primary.id}?format=json`, { headers: to, data: { name: primary.name, policy: primary.policy, allowedRoots: ['own'] } }))
		expect((await receive.fetch(`/remote.php/dav/files/${receiver}/no-reshare`, { method: 'MOVE', headers: { ...to, Destination: `${baseURL}/remote.php/dav/files/${receiver}/studio/no-reshare` } })).status()).toBe(201)
		const nested = await receive.post(`${api}/${studio.id}/public-links?format=json`, { headers: to, data: { name: 'Several folders', policy: { downloadScope: 'all' }, allowedRoots: ['own', 'no-reshare'] } })
		expect(nested.status(), await nested.text()).toBe(422)
	} finally {
		await Promise.all([give, receive, anonymous].map(context => context.dispose()))
		for (const userid of [giver, receiver]) await request.delete(`${usersApi}/${userid}?format=json`, { headers: admin })
	}
})
