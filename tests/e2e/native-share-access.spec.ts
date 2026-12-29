import { readFile } from 'node:fs/promises'
import type { APIRequestContext, APIResponse } from '@playwright/test'
import { expect, test } from '@playwright/test'
import type { Gallery, GalleryPublicLink } from '../../src/types.ts'

const authorization = `Basic ${Buffer.from('admin:admin').toString('base64')}`
const headers = { Authorization: authorization, 'OCS-APIRequest': 'true' }
const ajax = { 'X-Requested-With': 'XMLHttpRequest' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
const sharesApi = '/ocs/v2.php/apps/files_sharing/api/v1/shares'

async function checked<T>(response: APIResponse, status = 200): Promise<T> {
	expect(response.status(), await response.text()).toBe(status)
	return response.json() as Promise<T>
}

/** Every Nextcloud endpoint that accepts a link token must refuse a gallery link. */
async function expectNativeAccessClosed(request: APIRequestContext, token: string, file: string): Promise<void> {
	const legacy = { ...ajax, Authorization: `Basic ${Buffer.from(`${token}:`).toString('base64')}` }
	const dav = `/public.php/dav/files/${token}`
	const preview = `/index.php/apps/files_sharing/publicpreview/${token}?file=/${file}&x=4000&y=4000&a=1`
	const attempts: Record<string, Promise<APIResponse>> = {
		'WebDAV listing': request.fetch(`${dav}/`, { method: 'PROPFIND', headers: { ...ajax, Depth: '1' } }),
		'WebDAV file': request.get(`${dav}/${file}`),
		'WebDAV archive': request.get(`${dav}/?accept=zip`, { headers: { Accept: 'application/zip' } }),
		'WebDAV upload': request.put(`${dav}/intruder.txt`, { headers: ajax, data: 'x' }),
		'WebDAV upload into a new folder': request.put(`${dav}/intruder/file.txt`, { headers: ajax, data: 'x' }),
		'legacy WebDAV file': request.get(`/public.php/webdav/${file}`, { headers: legacy }),
		preview: request.get(preview),
		'preview with the interface header': request.get(preview, { headers: { 'x-nc-preview': 'true' } }),
		'share download': request.get(`/index.php/s/${token}/download?files=${file}`, { maxRedirects: 0 }),
		'share info': request.post('/index.php/apps/files_sharing/shareinfo', { data: { t: token } }),
	}
	for (const [name, attempt] of Object.entries(attempts)) {
		expect.soft((await attempt).status(), name).toBeGreaterThanOrEqual(400)
	}
}

for (const downloadScope of ['none', 'all'] as const) {
	test(`gallery links with download scope "${downloadScope}" open no native Nextcloud endpoint`, async ({ request }) => {
		const { folderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
		const gallery = await checked<Gallery>(await request.post(`${api}?format=json`, { headers, data: {
			folderId, title: `E2E Native access ${Date.now()}`, settings: { publicLocale: 'en', mode: 'collaboration', presentation: { watermarkText: 'PROOF' } },
		} }), 201)
		try {
			await checked(await request.post(`${api}/${gallery.id}/publish?format=json`, { headers, data: { downloadScope } }))
			const { items } = await checked<{ items: GalleryPublicLink[] }>(await request.get(`${api}/${gallery.id}/public-links?format=json`, { headers }))
			const token = new URL(items.find(link => link.primary)!.url).pathname.split('/').at(-1)!
			const app = `/index.php/apps/proofing_gallery/public/${token}`

			// The gallery itself keeps working and applies its own download scope.
			expect((await request.get(`/index.php/s/${token}`)).status()).toBe(200)
			const media = (await checked<{ items: Array<{ id: number, name: string, folder: boolean }> }>(await request.get(`${app}/gallery`))).items.find(item => !item.folder)!
			expect((await request.get(`${app}/media/${media.id}/preview`)).status()).toBe(200)
			expect((await request.get(`${app}/media/${media.id}/download`)).status()).toBe(downloadScope === 'none' ? 403 : 200)
			await expectNativeAccessClosed(request, token, encodeURIComponent(media.name))

			// Granting access again in Nextcloud's own sharing settings must not reopen it.
			const { ocs } = await checked<{ ocs: { data: Array<{ id: string, token: string }> } }>(await request.get(`${sharesApi}?format=json`, { headers }))
			const share = ocs.data.find(item => item.token === token)!
			await checked(await request.put(`${sharesApi}/${share.id}?format=json`, { headers, data: { permissions: 1 } }))
			await expectNativeAccessClosed(request, token, encodeURIComponent(media.name))
			expect((await request.get(`/index.php/s/${token}`)).status()).toBe(200)
		} finally {
			await request.delete(`${api}/${gallery.id}/publish?format=json`, { headers })
			await request.delete(`${api}/${gallery.id}?format=json`, { headers })
		}
	})
}
