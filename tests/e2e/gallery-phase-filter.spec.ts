import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const api = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
const list = '/ocs/v2.php/apps/proofing_gallery/api/v2/galleries'
type Listed = { id: number; status: string; workflowState: string }

// The list filter uses the phases of the status chips, so each phase returns only galleries in that phase.
test('the gallery list filters by the phases its status chips show', async ({ request }) => {
	const stable = JSON.parse(await readFile('test-results-e2e-state.json', 'utf8')) as { folderId: number }
	const created = await request.post(`${api}?format=json`, { headers, data: { folderId: stable.folderId, title: `Phase filter ${Date.now()}`, settings: { publicLocale: 'en' } } })
	expect(created.ok(), await created.text()).toBe(true)
	const { id } = await created.json() as { id: number }
	try {
		const ids = async (status: string) => {
			const response = await request.get(`${list}?format=json&limit=100&status=${status}`, { headers })
			expect(response.ok(), await response.text()).toBe(true)
			const payload = await response.json() as { items?: Listed[]; ocs?: { data: { items: Listed[] } } }
			const items = payload.items ?? payload.ocs!.data.items
			return { ids: items.map(item => item.id), items }
		}
		const draft = await ids('draft')
		expect(draft.ids).toContain(id)
		expect(draft.items.every(item => item.status === 'draft' && item.workflowState !== 'completed')).toBe(true)
		expect((await ids('preparing')).ids).not.toContain(id)
		const published = await request.post(`${api}/${id}/publish?format=json`, { headers, data: {} })
		expect(published.ok(), await published.text()).toBe(true)
		const listed = (await ids('published')).items.find(item => item.id === id)!
		const phase = listed.workflowState === 'live' ? 'shared' : listed.workflowState === 'response_received' ? 'responded' : 'preparing'
		expect((await ids(phase)).ids).toContain(id)
		expect((await ids('draft')).ids).not.toContain(id)
		for (const [status, state] of [['shared', 'live'], ['responded', 'response_received'], ['completed', 'completed']] as const) {
			expect((await ids(status)).items.every(item => item.workflowState === state)).toBe(true)
		}
		expect((await request.get(`${list}?format=json&status=nonsense`, { headers })).ok()).toBe(false)
	} finally {
		await request.delete(`${api}/${id}/publish?format=json`, { headers })
		await request.delete(`${api}/${id}?format=json`, { headers })
	}
})
