import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import type { Gallery } from '../../src/types.ts'

const authorization = `Basic ${Buffer.from('admin:admin').toString('base64')}`
const headers = { Authorization: authorization, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'

test('owner exports open as plain links without an OCS header or request token', async ({ request }) => {
	const { folderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
	const created = await request.post(`${api}?format=json`, { headers, data: { folderId, title: `E2E Owner exports ${Date.now()}`, settings: { publicLocale: 'en', mode: 'collaboration', review: { selections: true } } } })
	expect(created.status(), await created.text()).toBe(201)
	const gallery = await created.json() as Gallery
	try {
		const published = await request.post(`${api}/${gallery.id}/publish?format=json`, { headers, data: { downloadScope: 'none' } })
		expect(published.status(), await published.text()).toBe(200)
		const { shareToken } = await request.get(`${api}/${gallery.id}?format=json`, { headers }).then(response => response.json()) as Gallery
		const endpoint = `/index.php/apps/proofing_gallery/public/${shareToken}`
		const { items } = await request.get(`${endpoint}/gallery`).then(response => response.json()) as { items: Array<{ id: number, name: string, folder: boolean }> }
		const file = items.find(item => !item.folder)!
		const { nonce } = await request.post(`${endpoint}/session`, { data: { displayName: 'Export client' } }).then(response => response.json()) as { nonce: string }
		const selection = await request.post(`${endpoint}/collaboration/selections`, { headers: { 'X-Proofing-Nonce': nonce }, data: { name: 'Favourites', fileIds: [file.id] } })
		expect(selection.status(), await selection.text()).toBe(201)
		const { id } = await selection.json() as { id: string }

		const link = { headers: { Authorization: authorization } }
		const selectionExport = await request.get(`${api}/${gallery.id}/selections/${id}/export?format=csv`, link)
		expect(selectionExport.status()).toBe(200)
		expect(await selectionExport.text()).toContain(file.name)
		expect((await request.get(`${api}/${gallery.id}/privacy/export`, link)).status()).toBe(200)
	} finally {
		await request.delete(`${api}/${gallery.id}/publish?format=json`, { headers })
		await request.delete(`${api}/${gallery.id}?format=json`, { headers })
	}
})
