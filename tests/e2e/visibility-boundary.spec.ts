import { readFile } from 'node:fs/promises'
import type { APIRequestContext, APIResponse } from '@playwright/test'
import { expect, test } from '@playwright/test'
import type { Gallery, GalleryPublicLink } from '../../src/types.ts'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
type Cull = { fileId: number, revision: number }

async function checked<T>(response: APIResponse, status = 200): Promise<T> {
	expect(response.status(), await response.text()).toBe(status)
	return response.json() as Promise<T>
}
async function get(request: APIRequestContext, id: number): Promise<Gallery> { return checked(await request.get(`${api}/${id}?format=json`, { headers })) }
async function primaryLink(request: APIRequestContext, id: number): Promise<GalleryPublicLink> {
	const { items } = await checked<{ items: GalleryPublicLink[] }>(await request.get(`${api}/${id}/public-links?format=json`, { headers }))
	return items.find(link => link.primary)!
}
async function saveLink(request: APIRequestContext, id: number, link: GalleryPublicLink, patch: Record<string, unknown>): Promise<GalleryPublicLink> {
	return checked(await request.put(`${api}/${id}/public-links/${link.id}?format=json`, { headers, data: {
		name: link.name, policy: link.policy,
		feedbackPolicyMode: link.feedbackPolicyMode, permissionsPolicyMode: link.permissionsPolicyMode, navigationPolicyMode: link.navigationPolicyMode,
		startPath: link.startPath, allowedRoots: link.scopeMode === 'nodes' ? link.allowedRoots : [],
		viewMode: link.viewMode, groupDepth: link.groupDepth, minOwnerRating: link.minOwnerRating, publicLocale: link.publicLocale,
		reviewEnabled: link.reviewEnabled, reviewDueDate: link.reviewDueDate,
		reviewSelectionMinimum: link.reviewSelectionMinimum, reviewSelectionMaximum: link.reviewSelectionMaximum,
		...patch,
	} }))
}
async function updateSettings(request: APIRequestContext, id: number, settings: Record<string, unknown>): Promise<void> {
	const current = await get(request, id)
	await checked(await request.put(`${api}/${id}?format=json`, { headers, data: { settings, expectedRevision: current.revision } }))
}
async function cull(request: APIRequestContext, id: number, items: Array<Record<string, unknown>>): Promise<Cull[]> {
	return (await checked<{ items: Cull[] }>(await request.put(`${api}/${id}/media/cull?format=json`, { headers, data: { items } }))).items
}
function token(link: GalleryPublicLink): string { return new URL(link.url).pathname.split('/').at(-1)! }

test('owner rating minimums and culling rejects bound every public media route', async ({ request }) => {
	const { largeFolderId: folderId } = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { largeFolderId: number }
	const gallery = await checked<Gallery>(await request.post(`${api}?format=json`, { headers, data: { folderId, title: `Visibility boundary ${Date.now()}`, settings: {
		publicLocale: 'en', mode: 'collaboration',
	} } }), 201)
	let culls: Cull[] = []
	try {
		await checked(await request.post(`${api}/${gallery.id}/publish?format=json`, { headers, data: { downloadScope: 'all' } }))
		let link = await primaryLink(request, gallery.id)
		const endpoint = (suffix: string) => `/index.php/apps/proofing_gallery/public/${token(link)}/${suffix}`
		const listed = async (): Promise<number[]> => (await checked<{ items: Array<{ id: number, folder: boolean }> }>(await request.get(endpoint('gallery?limit=200'))))
			.items.filter(item => !item.folder).map(item => item.id)

		const files = await listed()
		expect(files.length).toBeGreaterThanOrEqual(4)
		const [kept, lowRated, rejected, unrated] = files
		culls = await cull(request, gallery.id, [
			{ fileId: kept, rating: 4, pick: 'pick', color: 'none', expectedRevision: 0 },
			{ fileId: lowRated, rating: 1, pick: 'none', color: 'none', expectedRevision: 0 },
			{ fileId: rejected, rating: 5, pick: 'reject', color: 'none', expectedRevision: 0 },
		])

		// Rejects are hidden from clients by default, even without a rating minimum.
		expect(await listed()).not.toContain(rejected)
		expect((await request.get(endpoint(`media/${rejected}/preview`))).status()).toBe(404)
		expect((await request.get(endpoint(`media/${unrated}/preview`))).status()).toBe(200)

		const session = await request.post(endpoint('session'), { data: { displayName: 'Boundary reviewer' } })
		expect(session.ok()).toBe(true)
		const { nonce } = await session.json() as { nonce: string }

		for (const viewMode of ['folder', 'recursive'] as const) {
			link = await saveLink(request, gallery.id, link, { viewMode, minOwnerRating: 3 })
			if (viewMode === 'recursive') await checked(await request.post(`${api}/${gallery.id}/media/index?format=json`, { headers }))
			await expect.poll(listed, { message: `${viewMode} listing` }).toEqual([kept])
			for (const hidden of [lowRated, rejected, unrated]) {
				for (const route of [`media/${hidden}/preview`, `media/${hidden}/stream`, `media/${hidden}/download`, `contact-sheet?fileIds=${hidden}`, `download/selection?fileIds=${hidden}`]) {
					expect((await request.get(endpoint(route))).status(), `${viewMode} ${route}`).toBeGreaterThanOrEqual(400)
				}
				const like = await request.post(endpoint(`collaboration/media/${hidden}/like`), { headers: { 'X-Proofing-Nonce': nonce } })
				expect(like.status(), `${viewMode} like ${hidden}`).toBeGreaterThanOrEqual(400)
			}
			expect((await request.get(endpoint(`media/${kept}/preview`))).status()).toBe(200)
		}

		await updateSettings(request, gallery.id, { security: { allowModeSwitch: false, hideRejectedInPresentation: false } })
		await expect.poll(listed, { message: 'rejects shown on request' }).toEqual(expect.arrayContaining([kept, rejected]))
		expect((await request.get(endpoint(`media/${rejected}/preview`))).status()).toBe(200)
	} finally {
		if (culls.length) await cull(request, gallery.id, culls.map(item => ({ fileId: item.fileId, rating: 0, pick: 'none', color: 'none', expectedRevision: item.revision })))
		await request.delete(`${api}/${gallery.id}/publish?format=json`, { headers })
		await request.delete(`${api}/${gallery.id}?format=json`, { headers })
	}
})
