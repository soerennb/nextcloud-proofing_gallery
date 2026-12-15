import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { promisify } from 'node:util'

import { expect, test } from '@playwright/test'

/*
 * Regression guard for the public gallery page (load-test finding pg-6f1y.15): one page of
 * 48 photos must stay within a fixed SQL budget. Nextcloud's own query log tags every query
 * with the request id, so concurrent cron or test traffic does not count against the budget.
 */

const PAGE_SIZE = 48
// Measured 2026-12-11 on Nextcloud 35 with Redis: 36 queries for a warm page of 48 photos with
// indexed metadata (495 before the load-test fixes; 222 before pg-btjd, which read the metadata
// and checked the XMP sidecar per photo and resolved every photo by path). The headroom absorbs
// Nextcloud-internal variation; one additional query per photo (+48) exceeds it.
const WARM_PAGE_BUDGET = 60
// The media index job queues the metadata job when its scan completes; both run here instead of
// waiting for the stack's five-minute cron.
const indexJobs = ['RebuildMediaIndexJob', 'IndexGalleryMetadataJob'].map(job => `OCA\\ProofingGallery\\BackgroundJob\\${job}`)

const headers = { Authorization: `Basic ${Buffer.from('admin:admin').toString('base64')}`, 'OCS-APIRequest': 'true' }
const galleries = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
const logFile = '/tmp/proofing-query-budget.log'
const run = promisify(execFile)

async function nextcloud(...args: string[]): Promise<string> {
	const { stdout } = await run('docker', ['compose', 'exec', '-T', '--user', 'www-data', 'nextcloud', ...args], { timeout: 60_000, maxBuffer: 64 * 1024 * 1024 })
	return stdout
}

async function setQueryLog(enabled: boolean): Promise<void> {
	if (enabled) {
		await nextcloud('rm', '-f', logFile)
		await nextcloud('php', 'occ', 'config:system:set', 'query_log_file_requestid', '--value=yes')
		await nextcloud('php', 'occ', 'config:system:set', 'query_log_file_parameters', '--value=yes')
		await nextcloud('php', 'occ', 'config:system:set', 'query_log_file', `--value=${logFile}`)
		return
	}
	for (const key of ['query_log_file', 'query_log_file_parameters', 'query_log_file_requestid']) {
		await nextcloud('php', 'occ', 'config:system:delete', key).catch(() => undefined)
	}
}

/** Counts the queries of the one request whose statements mention the probe marker. */
function queriesOfRequest(log: string, marker: string): number {
	const byRequest = new Map<string, number>()
	const matching = new Set<string>()
	for (const line of log.split('\n')) {
		const tab = line.indexOf('\t')
		if (tab <= 0) continue
		const requestId = line.slice(0, tab)
		byRequest.set(requestId, (byRequest.get(requestId) ?? 0) + 1)
		if (line.includes(marker)) matching.add(requestId)
	}
	expect(matching.size, 'exactly one logged request reads the probe link').toBe(1)
	return byRequest.get([...matching][0]!)!
}

test('a public gallery page of 48 photos stays within its SQL budget', async ({ request, baseURL }) => {
	test.skip(!['localhost', '127.0.0.1'].includes(new URL(baseURL!).hostname), 'Needs the local Docker stack to read the Nextcloud query log')
	test.setTimeout(180_000)
	const dav = `/remote.php/dav/files/admin/ProofingQueryBudget-${randomUUID()}`
	let galleryId: number | null = null
	try {
		expect((await request.fetch(dav, { method: 'MKCOL', headers })).status()).toBe(201)
		const image = await readFile('tests/e2e/fixtures/kiosk.jpg')
		for (let offset = 0; offset < PAGE_SIZE; offset += 12) {
			await Promise.all(Array.from({ length: 12 }, (_, index) => request.put(`${dav}/photo-${String(offset + index + 1).padStart(2, '0')}.jpg`, { headers, data: image })
				.then(response => expect(response.status()).toBe(201))))
		}
		const xml = await request.fetch(dav, { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' }).then(response => response.text())
		const folderId = Number(xml.match(/<(?:oc:)?fileid>(\d+)<\/(?:oc:)?fileid>/)?.[1])
		expect(folderId).toBeGreaterThan(0)
		const created = await request.post(`${galleries}?format=json`, { headers, data: { folderId, title: `Query budget ${Date.now()}`, settings: { publicLocale: 'en' } } })
		expect(created.status()).toBe(201)
		galleryId = (await created.json() as { id: number }).id
		const published = await request.post(`${galleries}/${galleryId}/publish?format=json`, { headers, data: {} })
		expect(published.ok()).toBe(true)
		const token = (await published.json() as { gallery: { shareToken: string } }).gallery.shareToken
		const endpoint = `/apps/proofing_gallery/public/${token}/gallery?limit=${PAGE_SIZE}`

		// Index the metadata as cron would, so the page takes its slower, fully indexed path. The
		// first visit also builds the folder order cache; the budget applies to every later visit.
		await expect.poll(async () => {
			await nextcloud('php', 'occ', 'background-job:worker', '--once', ...indexJobs)
			const page = await request.get(endpoint)
			expect(page.status()).toBe(200)
			const items = (await page.json() as { items: { metadata: { state: string } }[] }).items
			expect(items).toHaveLength(PAGE_SIZE)
			return items.filter(item => item.metadata.state === 'ready').length
		}, { timeout: 120_000, intervals: [500] }).toBe(PAGE_SIZE)

		await setQueryLog(true)
		try {
			const measured = await request.get(endpoint)
			expect(measured.status()).toBe(200)
			expect((await measured.json() as { items: unknown[] }).items).toHaveLength(PAGE_SIZE)
		} finally {
			await setQueryLog(false)
		}
		const queries = queriesOfRequest(await nextcloud('cat', logFile), token)
		test.info().annotations.push({ type: 'queries', description: String(queries) })
		expect(queries, `SQL queries for one public page of ${PAGE_SIZE} photos`).toBeLessThanOrEqual(WARM_PAGE_BUDGET)
	} finally {
		await nextcloud('rm', '-f', logFile).catch(() => undefined)
		if (galleryId) await request.delete(`${galleries}/${galleryId}?format=json`, { headers })
		await request.delete(dav, { headers })
	}
})

/*
 * Folder comment badges (pg-orwy.8): with a completed media index, a folder summary reads only
 * comments below the requested folder, so commented images elsewhere in the gallery cost nothing.
 */
const OTHER_COMMENTED = 24
// Measured 2026-12-15 on Nextcloud 35: 29 queries with the index-narrowed summary, 99 when every
// commented image in the gallery is resolved (about three queries per file).
const FOLDER_BADGE_BUDGET = 45

test('a folder comment badge does not grow with commented images in other folders', async ({ request, baseURL }) => {
	test.skip(!['localhost', '127.0.0.1'].includes(new URL(baseURL!).hostname), 'Needs the local Docker stack to read the Nextcloud query log')
	test.setTimeout(180_000)
	const dav = `/remote.php/dav/files/admin/ProofingBadgeBudget-${randomUUID()}`
	let galleryId: number | null = null
	try {
		for (const path of ['', '/Small', '/Large']) expect((await request.fetch(dav + path, { method: 'MKCOL', headers })).status()).toBe(201)
		const image = await readFile('tests/e2e/fixtures/kiosk.jpg')
		const files = ['Small/a.jpg', 'Small/b.jpg', ...Array.from({ length: OTHER_COMMENTED }, (_, index) => `Large/photo-${String(index + 1).padStart(2, '0')}.jpg`)]
		for (let offset = 0; offset < files.length; offset += 12) {
			await Promise.all(files.slice(offset, offset + 12).map(path => request.put(`${dav}/${path}`, { headers, data: image })
				.then(response => expect(response.status()).toBe(201))))
		}
		const xml = await request.fetch(dav, { method: 'PROPFIND', headers: { ...headers, Depth: '0' }, data: '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' }).then(response => response.text())
		const folderId = Number(xml.match(/<(?:oc:)?fileid>(\d+)<\/(?:oc:)?fileid>/)?.[1])
		const created = await request.post(`${galleries}?format=json`, { headers, data: { folderId, title: `Badge budget ${Date.now()}`, settings: { mode: 'collaboration', publicLocale: 'en', review: { comments: true, visibility: 'collaborative' } } } })
		expect(created.status(), await created.text()).toBe(201)
		galleryId = (await created.json() as { id: number }).id
		const published = await request.post(`${galleries}/${galleryId}/publish?format=json`, { headers, data: {} })
		expect(published.ok()).toBe(true)
		const token = (await published.json() as { gallery: { shareToken: string } }).gallery.shareToken
		const endpoint = `/apps/proofing_gallery/public/${token}`
		const session = await request.post(`${endpoint}/session`, { data: { displayName: 'Budget reviewer' } }).then(response => response.json()) as { nonce: string }
		const listing = async (path: string) => (await request.get(`${endpoint}/gallery?limit=100${path ? `&path=${encodeURIComponent(path)}` : ''}`).then(response => response.json()) as { items: { id: number; name: string }[] }).items
		const small = (await listing('')).find(item => item.name === 'Small')!.id
		for (const item of [...await listing('Small'), ...await listing('Large')]) {
			const response = await request.post(`${endpoint}/collaboration/media/${item.id}/comments`, { headers: { 'X-Proofing-Nonce': session.nonce }, data: { body: 'Budget comment' } })
			expect(response.status(), await response.text()).toBe(201)
		}
		const badges = `${endpoint}/collaboration/comment-badges?fileIds=${small}`
		// One scan batch indexes this small gallery completely.
		const indexed = await request.post(`${galleries}/${galleryId}/media/index?format=json`, { headers })
		expect(indexed.ok(), await indexed.text()).toBe(true)
		expect((await indexed.json() as { complete: boolean }).complete).toBe(true)
		await expect.poll(async () => (await request.get(badges).then(response => response.json())).items[small]).toEqual({ count: 2, hasUnread: false })

		await setQueryLog(true)
		try {
			expect((await request.get(badges)).status()).toBe(200)
		} finally {
			await setQueryLog(false)
		}
		const queries = queriesOfRequest(await nextcloud('cat', logFile), token)
		test.info().annotations.push({ type: 'queries', description: String(queries) })
		expect(queries, 'SQL queries for one folder badge').toBeLessThanOrEqual(FOLDER_BADGE_BUDGET)
	} finally {
		await nextcloud('rm', '-f', logFile).catch(() => undefined)
		if (galleryId) await request.delete(`${galleries}/${galleryId}?format=json`, { headers })
		await request.delete(dav, { headers })
	}
})
