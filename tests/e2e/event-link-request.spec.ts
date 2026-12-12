import type { APIRequestContext } from '@playwright/test'

import { expect, test } from '@playwright/test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { resolveMailpitUrl } from '../../scripts/lib/mailpit-url.mjs'

const run = promisify(execFile)
const auth = `Basic ${Buffer.from('admin:admin').toString('base64')}`
const headers = { Authorization: auth, 'OCS-APIRequest': 'true' }
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const mailpitUrl = resolveMailpitUrl(process.env)

function occ(...args: string[]) {
	return run('docker', ['compose', 'exec', '-T', '--user', 'www-data', 'nextcloud', 'php', 'occ', ...args])
}

// Runs the queued jobs of one class now instead of waiting for cron.
async function runJobs(jobClass: string) {
	const { stdout } = await occ('background-job:list', `--class=${jobClass}`, '--output=json')
	for (const job of JSON.parse(stdout) as Array<{ id: number }>) {
		await occ('background-job:execute', String(job.id), '--force-execute')
	}
}

async function mailsTo(request: APIRequestContext, address: string): Promise<number> {
	const result = await request.get(`${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`).then((response) => response.json()) as { messages_count: number }
	return result.messages_count
}

test('event guests ask for their personal link again without learning who was invited', async ({ page, request, baseURL }) => {
	test.setTimeout(120_000)
	const stamp = Date.now()
	const invited = `invited-${stamp}@example.test`
	const stranger = `stranger-${stamp}@example.test`
	const dav = `${baseURL}/remote.php/dav/files/admin/ProofingGalleryE2ELinkRequest-${stamp}`
	expect((await request.fetch(dav, { method: 'MKCOL', headers })).status()).toBe(201)
	for (const folder of ['Allgemein', 'Kind']) {
		expect((await request.fetch(`${dav}/${folder}`, { method: 'MKCOL', headers })).status()).toBe(201)
		expect((await request.put(`${dav}/${folder}/photo.png`, { headers: { ...headers, 'Content-Type': 'image/png' }, data: png })).ok()).toBe(true)
	}
	const propfind = await request.fetch(dav, { method: 'PROPFIND', headers: { ...headers, Depth: '0', 'Content-Type': 'application/xml' }, data: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>' })
	const folderId = Number((await propfind.text()).match(/<(?:oc:)?fileid>(\d+)<\/(?:oc:)?fileid>/)?.[1])
	const created = await request.post(`${baseURL}/ocs/v2.php/apps/proofing_gallery/api/v1/projects?format=json`, { headers, data: { folderId, title: `Link request ${stamp}`, sourceMode: 'existing', deliveryMode: 'event' } })
	expect(created.status()).toBe(201)
	const gallery = await created.json() as { id: number }
	const event = `${baseURL}/ocs/v2.php/apps/proofing_gallery/api/v2/galleries/${gallery.id}/event`
	const initial = await request.get(`${event}/setup?format=json`, { headers }).then((response) => response.json()) as { revision: number, folders: Array<{ id: number, path: string }> }
	const idFor = (path: string) => initial.folders.find((folder) => folder.path === path)!.id
	const setup = {
		currentStep: 'review',
		folderAssignments: [{ folderId: idFor('Allgemein'), role: 'shared' }, { folderId: idFor('Kind'), role: 'private' }],
		recipients: [{ key: `linkrequest${stamp}`, folderId: idFor('Kind'), groupFolderIds: [], name: 'Familie Kind', email: invited, locale: 'en', pin: '' }],
		delivery: { pinMode: 'none', expiresAt: '', releaseMode: 'draft', releaseAt: '', sendInvitations: true },
	}
	const saved = await request.put(`${event}/setup?format=json`, { headers, data: { setup, expectedRevision: initial.revision } }).then((response) => response.json()) as { revision: number }
	const delivered = await request.post(`${event}/deliver?format=json`, { headers, data: { setupRevision: saved.revision, requestKey: `linkrequest_${stamp}` } })
	expect(delivered.status()).toBe(201)
	const wave = (await delivered.json() as { wave: { id: number } }).wave
	const released = await request.post(`${event}/waves/${wave.id}/release?format=json`, { headers })
	expect(released.status()).toBe(202)
	const token = (await released.json() as { gallery: { shareToken: string } }).gallery.shareToken
	await runJobs('OCA\\ProofingGallery\\BackgroundJob\\ProcessEventWaveJob')
	await expect.poll(() => mailsTo(request, invited), { timeout: 30_000 }).toBe(1)

	await occ('config:app:set', 'proofing_gallery', 'event_link_resend_gap', '--value=0', '--type=integer')
	try {
		await page.goto(`${baseURL}/index.php/s/${token}`)
		const form = page.getByRole('textbox', { name: 'Send my personal link again' })
		await expect(form).toBeVisible()
		const answer = 'If this address received a personal link for this event, it is on its way again.'

		// An address that was never invited gets exactly the same answer.
		await form.fill(stranger)
		await page.getByRole('button', { name: 'Send link' }).click()
		await expect(page.getByRole('status').filter({ hasText: answer })).toBeVisible()
		await page.reload()
		await form.fill(invited)
		await page.getByRole('button', { name: 'Send link' }).click()
		await expect(page.getByRole('status').filter({ hasText: answer })).toBeVisible()

		await runJobs('OCA\\ProofingGallery\\BackgroundJob\\SendEventLinkRequestJob')
		await expect.poll(() => mailsTo(request, invited), { timeout: 30_000 }).toBe(2)
		expect(await mailsTo(request, stranger)).toBe(0)

		// Malformed addresses are refused, and a personal link offers no request at all.
		const endpoint = `${baseURL}/index.php/apps/proofing_gallery/public`
		expect((await request.post(`${endpoint}/${token}/event-link-request`, { data: { email: 'not-an-address' } })).status()).toBe(422)
		const recipients = await request.get(`${event}/recipients?format=json`, { headers }).then((response) => response.json()) as { items: Array<{ link: { url: string } | null }> }
		const personalToken = new URL(recipients.items[0].link!.url).pathname.split('/').filter(Boolean).at(-1)
		expect((await request.post(`${endpoint}/${personalToken}/event-link-request`, { data: { email: invited } })).status()).toBe(404)
		const personalPage = await request.get(`${endpoint}/${personalToken}/gallery`).then((response) => response.json()) as { gallery: { eventDelivery: { linkRequest?: boolean } } }
		expect(personalPage.gallery.eventDelivery.linkRequest).toBe(false)
	} finally {
		await occ('config:app:delete', 'proofing_gallery', 'event_link_resend_gap')
	}
})
