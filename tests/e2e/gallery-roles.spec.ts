import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { APIResponse } from '@playwright/test'
import { expect, test } from '@playwright/test'
import type { Gallery } from '../../src/types.ts'

const api = '/ocs/v2.php/apps/proofing_gallery/api/v1'
const usersApi = '/ocs/v2.php/cloud/users'
const flowsApi = '/ocs/v2.php/apps/workflowengine/api/v1/workflows/user'
const as = (user: string, password: string) => ({ Authorization: `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`, 'OCS-APIRequest': 'true' })
const admin = as('admin', 'admin')

async function checked<T>(response: APIResponse, status = 200): Promise<T> {
	expect(response.status(), await response.text()).toBe(status)
	return response.json() as Promise<T>
}

test('editors and viewers stay within their role', async ({ baseURL, playwright, request }) => {
	const suffix = randomUUID().slice(0, 8)
	const password = `E2e-${randomUUID()}`
	const names = ['owner', 'editor', 'viewer'].map(role => `e2e-${role}-${suffix}`)
	const [owner, editor, viewer] = names.map(name => as(name, password))
	// One context per person: a shared one would keep the first session cookie.
	const [own, edit, view, anonymous] = await Promise.all(Array.from({ length: 4 }, () => playwright.request.newContext({ baseURL })))
	const dav = `/remote.php/dav/files/${names[0]}`
	const photo = await readFile('tests/e2e/fixtures/kiosk.jpg')
	const fileId = async (path: string): Promise<number> => {
		const response = await own.fetch(`${dav}/${path}`, { method: 'PROPFIND', headers: { ...owner, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
		return Number(/<oc:fileid>(\d+)</.exec(await response.text())![1])
	}
	try {
		for (const userid of names) await checked(await request.post(`${usersApi}?format=json`, { headers: admin, data: { userid, password } }))
		for (const folder of ['shoot', 'private']) {
			expect((await own.fetch(`${dav}/${folder}`, { method: 'MKCOL', headers: owner })).status()).toBe(201)
			expect((await own.put(`${dav}/${folder}/photo.jpg`, { headers: owner, data: photo })).status()).toBeLessThan(300)
		}
		const folderId = await fileId('shoot')
		const shown = await fileId('shoot/photo.jpg')
		const secret = await fileId('private/photo.jpg')
		const gallery = await checked<Gallery>(await own.post(`${api}/galleries?format=json`, { headers: owner, data: { folderId, title: 'Roles', settings: { presentation: { watermarkText: 'PROOF' } } } }), 201)
		const collection = await checked<Gallery>(await own.post(`${api}/galleries?format=json`, { headers: owner, data: { title: 'Picks', sourceType: 'collection' } }), 201)
		await checked(await own.put(`${api}/galleries/${collection.id}/collection?format=json`, { headers: owner, data: { revision: collection.revision, items: [{ sourceGalleryId: gallery.id, fileId: shown }] } }))
		for (const id of [gallery.id, collection.id]) {
			for (const [principalId, role] of [[names[1], 'editor'], [names[2], 'viewer']]) {
				await checked(await own.put(`${api}/galleries/${id}/managers?format=json`, { headers: owner, data: { type: 'user', principalId, role } }), 201)
			}
		}

		// A stored but unused title image must not open other files of the owner.
		for (const heroSource of ['none', 'cover', 'custom']) {
			expect((await edit.put(`${api}/galleries/${collection.id}?format=json`, { headers: editor, data: { settings: { presentation: { heroSource, heroFileId: secret } } } })).status(), heroSource).toBe(422)
		}
		expect((await edit.get(`/index.php/apps/proofing_gallery/media/${collection.id}/${shown}/preview`, { headers: editor })).status()).toBe(200)
		expect((await edit.get(`/index.php/apps/proofing_gallery/media/${collection.id}/${secret}/preview`, { headers: editor })).status()).toBe(404)

		// A viewer's personal Flow must not act with the rights of the owner; the owner's own Flow still runs.
		for (const [context, headers, operation] of [[view, viewer, 'publish'], [own, owner, 'complete']] as const) {
			const flow = await context.post(`${flowsApi}?format=json`, { headers, data: {
				class: 'OCA\\ProofingGallery\\Workflow\\GalleryOperation', name: '', operation, entity: 'OCA\\ProofingGallery\\Workflow\\GalleryEntity',
				events: ['OCA\\ProofingGallery\\Event\\GalleryIntegrationEvent'],
				checks: [{ class: 'OCA\\WorkflowEngine\\Check\\RequestUserAgent', operator: '!is', value: 'no such client' }],
			} })
			expect(flow.status(), await flow.text()).toBe(200)
		}
		const { revision } = await checked<Gallery>(await own.get(`${api}/galleries/${gallery.id}?format=json`, { headers: owner }))
		await checked(await own.put(`${api}/agent/galleries/${gallery.id}?format=json`, { headers: owner, data: { requestId: randomUUID(), changes: { title: 'Roles changed', expectedRevision: revision } } }))
		expect(await checked<Gallery>(await own.get(`${api}/galleries/${gallery.id}?format=json`, { headers: owner }))).toMatchObject({ title: 'Roles changed', status: 'draft', workflowState: 'completed' })

		const published = await checked<{ gallery: { shareToken: string } }>(await own.post(`${api}/galleries/${gallery.id}/publish?format=json`, { headers: owner, data: { downloadScope: 'none' } }))
		const seen = await checked<Gallery>(await view.get(`${api}/galleries/${gallery.id}?format=json`, { headers: viewer }))
		expect(seen.shareToken).toBeNull()

		// Editors change the look, and may send every setting back unchanged, but not what clients may download.
		await checked(await edit.put(`${api}/galleries/${gallery.id}?format=json`, { headers: editor, data: { title: 'Edited', settings: { ...seen.settings, presentation: { ...seen.settings.presentation, theme: 'dark' } } } }))
		for (const settings of [
			{ delivery: { downloadScope: 'all' } },
			{ allowDownloads: true },
			{ presentation: { watermarkText: '' } },
			{ appearance: { watermarkText: '' } },
			{ lifecycle: { enabled: true, trigger: 'after_completion', revokeAfterDays: 0, archiveAfterDays: 0 } },
		]) {
			const refused = await edit.put(`${api}/galleries/${gallery.id}?format=json`, { headers: editor, data: { settings } })
			expect(refused.status(), JSON.stringify(settings)).toBe(422)
		}
		expect((await anonymous.get(`/index.php/apps/proofing_gallery/public/${published.gallery.shareToken}/media/${shown}/download`)).status()).toBe(403)
	} finally {
		await Promise.all([own, edit, view, anonymous].map(context => context.dispose()))
		for (const userid of names) await request.delete(`${usersApi}/${userid}?format=json`, { headers: admin })
	}
})
