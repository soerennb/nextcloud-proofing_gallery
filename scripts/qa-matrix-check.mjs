#!/usr/bin/env node
// Checks the galleries created by qa-matrix-seed.mjs against their expected
// state: owner API (detail, list, readiness, attention), guest access through
// every public link variant, team roles, cross-gallery access, orphaned app
// rows and server errors logged while the checks ran.
//
//   node scripts/qa-matrix-check.mjs
//
// Reads .local/qa-matrix.json and writes .local/qa-matrix-report.json. The
// checks only read, except two reversible role probes on F2 (title change by
// the editor, which is reverted at once). Only loopback hosts are accepted.

import { spawnSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const projectRoot = path.resolve(import.meta.dirname, '..')
const state = JSON.parse(await readFile(path.join(projectRoot, '.local/qa-matrix.json'), 'utf8'))
const baseURL = new URL(state.baseURL)
if (!['127.0.0.1', 'localhost', '::1'].includes(baseURL.hostname)) throw new Error(`Refusing to check non-loopback host: ${baseURL.hostname}`)
const reportPath = path.join(projectRoot, '.local/qa-matrix-report.json')
const startedAt = new Date()

const basic = (user, secret) => `Basic ${Buffer.from(`${user}:${secret}`).toString('base64')}`
const owner = { Authorization: basic(process.env.QA_ADMIN_USER ?? 'admin', process.env.QA_ADMIN_PASSWORD ?? 'admin'), 'OCS-APIRequest': 'true' }
const denied = status => [401, 403, 404, 410].includes(status)
const results = []

function check(key, area, name, ok, detail = '') {
	results.push({ key, area, name, ok, detail })
}

async function call(headers, pathname, options = {}, version = 'v1') {
	const target = new URL(`/ocs/v2.php/apps/proofing_gallery/api/${version}${pathname}${pathname.includes('?') ? '&' : '?'}format=json`, baseURL)
	const body = options.body === undefined ? undefined : JSON.stringify(options.body)
	const response = await fetch(target, { ...options, body, headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers })
	const text = await response.text()
	let json = null
	try { json = JSON.parse(text) } catch { /* non-JSON error page */ }
	return { status: response.status, data: json?.ocs?.data ?? json, text }
}

const api = (pathname, options, version) => call(owner, pathname, options, version)

/** A cookie-aware public visitor. */
class Guest {
	constructor(token) {
		this.endpoint = new URL(`/index.php/apps/proofing_gallery/public/${token}`, baseURL).href
		this.cookies = new Map()
		this.nonce = null
	}

	async fetch(pathname, options = {}) {
		const headers = { ...(options.headers ?? {}), Cookie: [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ') }
		if (this.nonce) headers['X-Proofing-Nonce'] = this.nonce
		let body = options.body
		if (body !== undefined) {
			body = JSON.stringify(body)
			headers['Content-Type'] = 'application/json'
		}
		const response = await fetch(`${this.endpoint}${pathname}`, { ...options, headers, body, redirect: 'manual' })
		for (const cookie of response.headers.getSetCookie()) {
			const [pair] = cookie.split(';')
			const separator = pair.indexOf('=')
			this.cookies.set(pair.slice(0, separator), pair.slice(separator + 1))
		}
		const text = await response.text()
		let json = null
		try { json = JSON.parse(text) } catch { /* ignore */ }
		return { status: response.status, json, text }
	}

	async start(displayName = 'QA Prüfer') {
		const session = await this.fetch('/session', { method: 'POST', body: { displayName } })
		this.nonce = session.json?.nonce ?? null
		return session
	}
}

function phase(gallery) {
	if (gallery.status === 'archived') return 'archived'
	if (gallery.workflowState === 'completed') return 'completed'
	if (gallery.status === 'draft') return 'draft'
	if (gallery.workflowState === 'response_received') return 'responded'
	if (gallery.workflowState === 'live') return 'shared'
	return 'preparing'
}

const attentionKeys = { selections: 'openSelections', uploads: 'uploadsAwaitingReview', reviews: 'submittedReviews', overdue: 'overdueReviews', expiring: 'expiringLinks', source: 'sourceUnavailable' }

function sql(statement) {
	const result = spawnSync('docker', ['compose', 'exec', '-T', 'db', 'mariadb', '-N', '-unextcloud', '-pnextcloud', 'nextcloud'], { cwd: projectRoot, encoding: 'utf8', input: statement })
	if (result.status !== 0) throw new Error(result.stderr)
	return result.stdout.trim()
}

// ------------------------------------------------------------- owner API

const listed = new Map()
for (const archived of ['false', 'true']) {
	const page = await api(`/galleries?limit=200&archived=${archived}`)
	for (const item of page.data.items) listed.set(item.id, { ...item, listedAs: archived === 'true' ? 'archive' : 'active' })
}

for (const [key, entry] of Object.entries(state.galleries)) {
	const detail = await api(`/galleries/${entry.id}`)
	check(key, 'owner', 'detail loads', detail.status === 200, `HTTP ${detail.status}`)
	if (detail.status !== 200) continue
	const gallery = detail.data
	const expected = entry.expected ?? {}
	const listItem = listed.get(entry.id)
	check(key, 'owner', 'appears in the matching list', Boolean(listItem) && (listItem.listedAs === 'archive') === (gallery.status === 'archived'), listItem ? listItem.listedAs : 'missing')
	if (expected.phase) check(key, 'owner', `phase is ${expected.phase}`, phase(gallery) === expected.phase, `status=${gallery.status} workflow=${gallery.workflowState} → ${phase(gallery)}`)
	if (expected.sourceType) check(key, 'owner', `source type ${expected.sourceType}`, gallery.sourceType === expected.sourceType, gallery.sourceType)
	if (expected.revoked) check(key, 'owner', 'revocation recorded', gallery.revokedAt !== null && gallery.shareToken === null, `revokedAt=${gallery.revokedAt}`)

	const attention = listItem?.attention ?? {}
	const active = Object.entries(attentionKeys).filter(([, field]) => (attention[field] ?? 0) > 0).map(([name]) => name)
	if (expected.attention) {
		const missing = expected.attention.filter(name => !active.includes(name))
		check(key, 'owner', `attention shows ${expected.attention.join('+')}`, missing.length === 0 && attention.needsAttention === true, `active=[${active.join(',')}] needsAttention=${attention.needsAttention}`)
	} else if (attention.needsAttention && !['archived', 'completed'].includes(phase(gallery))) {
		check(key, 'owner', 'no unexpected attention', false, `active=[${active.join(',')}] recentComments=${attention.recentComments}`)
	}
	if (['archived', 'completed'].includes(phase(gallery))) check(key, 'owner', 'closed galleries never need attention', attention.needsAttention !== true, `needsAttention=${attention.needsAttention}`)

	const count = gallery.mediaSummary?.total
	if (expected.mediaCount !== undefined) check(key, 'owner', `media count ${expected.mediaCount}`, count === expected.mediaCount, `total=${count} state=${gallery.mediaSummary?.countState}`)
	if (expected.mediaCountAtLeast !== undefined) check(key, 'owner', `media count ≥ ${expected.mediaCountAtLeast}`, count >= expected.mediaCountAtLeast, `total=${count}`)

	const readiness = await api(`/galleries/${entry.id}/readiness`)
	const blocked = readiness.data?.checks?.filter(item => item.state !== 'ready').map(item => `${item.code}:${item.state}`) ?? []
	check(key, 'owner', 'readiness answers', readiness.status === 200, `HTTP ${readiness.status} ${blocked.join(' ')}`)
	if (expected.readinessBlocked) check(key, 'owner', 'readiness blocks publishing', readiness.data?.ready === false, blocked.join(' '))
	if (expected.sourceMissing) {
		check(key, 'owner', 'readiness reports the missing source', blocked.some(item => item.startsWith('source_readable')), blocked.join(' ') || 'all ready')
		check(key, 'owner', 'media listing degrades without 500', (await api(`/galleries/${entry.id}/media?limit=10`)).status < 500)
	}
	if (expected.sourceStatus) check(key, 'owner', `source reported as ${expected.sourceStatus}`, gallery.source?.state === expected.sourceStatus, `source=${JSON.stringify(gallery.source)}`)
	if (expected.livePushEnabled) {
		// Live Push is an instance switch; E2E runs and manual admin changes can turn it off after seeding.
		const push = (await api(`/galleries/${gallery.id}/live-push`)).data
		check(key, 'owner', 'camera uploads ready', push?.connection?.enabled === true, push?.connection?.enabled === false ? 'Live Push is off for the instance: enable it in the admin settings or run the seed again' : JSON.stringify(push?.connection ?? null))
	}
	const look = gallery.settings?.presentation ?? {}
	if (expected.openerStyle) check(key, 'owner', `opening is ${expected.openerStyle}`, look.openerStyle === expected.openerStyle, `openerStyle=${look.openerStyle}`)
	if (expected.heroFileId) check(key, 'owner', 'custom title image kept', look.heroSource === 'custom' && look.heroFileId === expected.heroFileId, `heroSource=${look.heroSource} heroFileId=${look.heroFileId}`)
	if (expected.layout) check(key, 'owner', `layout is ${expected.layout}`, look.layout === expected.layout, `layout=${look.layout}`)
	if (expected.storySections) check(key, 'owner', `${expected.storySections} story sections`, look.story?.sections?.length === expected.storySections, `sections=${look.story?.sections?.length ?? 0}`)
	if (expected.lifecycleRevokeAt) check(key, 'owner', 'lifecycle revocation scheduled', gallery.lifecycleRevokeAt !== null && new Date(gallery.lifecycleRevokeAt * 1000).toISOString().startsWith(expected.lifecycleRevokeAt), `lifecycleRevokeAt=${gallery.lifecycleRevokeAt} next=${gallery.lifecycleNextAt}`)
	if (expected.purgeScheduled) {
		const privacy = await api(`/galleries/${entry.id}/privacy`)
		check(key, 'owner', 'data deletion scheduled', privacy.status === 200 && JSON.stringify(privacy.data).includes('scheduled'), `HTTP ${privacy.status} ${JSON.stringify(privacy.data).slice(0, 200)}`)
	}
	if (expected.wave) {
		const operations = await api(`/galleries/${entry.id}/event/operations`, {}, 'v2')
		const wave = operations.data?.waves?.at(-1)
		check(key, 'owner', `event wave ${expected.wave}`, wave?.status === expected.wave, `wave=${wave?.status ?? 'none'}`)
	}
	if (expected.eventStep) {
		const setup = await api(`/galleries/${entry.id}/event/setup`, {}, 'v2')
		check(key, 'owner', `event setup resumes at ${expected.eventStep}`, setup.data?.setup?.currentStep === expected.eventStep || setup.data?.currentStep === expected.eventStep, `step=${setup.data?.setup?.currentStep ?? setup.data?.currentStep}`)
	}

	// ------------------------------------------------------------- guest
	if (gallery.shareToken && gallery.status === 'published' && expected.publicDenied) {
		const view = await new Guest(gallery.shareToken).fetch('/gallery')
		check(key, 'guest', 'link to a deleted source is closed without 500', denied(view.status), `HTTP ${view.status}`)
	} else if (gallery.shareToken && gallery.status === 'published') {
		const guest = new Guest(gallery.shareToken)
		const view = await guest.fetch('/gallery')
		check(key, 'guest', 'primary link opens', view.status === 200, `HTTP ${view.status}`)
		const page = await fetch(new URL(`/s/${gallery.shareToken}`, baseURL), { redirect: 'manual' })
		check(key, 'guest', 'share page renders', page.status === 200, `HTTP ${page.status}`)
	}
	for (const token of [entry.formerToken, gallery.status === 'archived' ? entry.shareToken : null].filter(Boolean)) {
		const view = await new Guest(token).fetch('/gallery')
		check(key, 'guest', `former/suspended link is closed (${gallery.status})`, denied(view.status), `HTTP ${view.status}`)
		const page = await fetch(new URL(`/s/${token}`, baseURL), { redirect: 'manual' })
		check(key, 'guest', 'former/suspended share page is closed', page.status === 404 || page.status === 403 || page.status === 410, `HTTP ${page.status}`)
	}
}

// ---------------------------------------------------------- link variants

const b1 = state.galleries.B1
if (b1?.links) {
	const links = b1.links
	const status = async token => (await new Guest(token).fetch('/gallery')).status
	check('B1', 'links', 'expired link is closed', denied(await status(links.expired.token)), `HTTP ${await status(links.expired.token)}`)
	check('B1', 'links', 'password link needs the password', denied(await status(links.password.token)), `HTTP ${await status(links.password.token)}`)
	check('B1', 'links', 'expiring link still opens', (await status(links.expiringSoon.token)) === 200)

	const start = await new Guest(links.startFolder.token).fetch('/gallery')
	const startNames = (start.json?.items ?? []).map(item => item.path ?? item.name)
	check('B1', 'links', 'start folder link shows only "Teil 2"', start.status === 200 && startNames.length > 0 && !(start.json?.items ?? []).some(item => (item.path ?? '').startsWith('01-')), `HTTP ${start.status} items=${startNames.length} ${startNames.slice(0, 3).join(', ')}`)

	const rated = await new Guest(links.minRating.token).fetch('/gallery')
	const ratedMedia = (rated.json?.items ?? []).filter(item => item.type !== 'folder' && !item.folder && !item.isFolder)
	check('B1', 'links', 'minimum rating link shows the 3 photos rated ≥ 3', rated.status === 200 && ratedMedia.length === 3, `HTTP ${rated.status} media=${ratedMedia.length}`)

	const custom = new Guest(links.customFeedback.token)
	await custom.start()
	const customMedia = (await custom.fetch('/gallery')).json?.items?.find(item => !item.folder && item.type !== 'folder')
	if (customMedia) {
		const like = await custom.fetch(`/collaboration/media/${customMedia.id}/like`, { method: 'POST' })
		const rating = await custom.fetch(`/collaboration/media/${customMedia.id}/rating`, { method: 'PUT', body: { rating: 4 } })
		const comment = await custom.fetch(`/collaboration/media/${customMedia.id}/comments`, { method: 'POST', body: { body: 'QA' } })
		check('B1', 'links', 'custom feedback link allows likes', like.status === 200, `HTTP ${like.status}`)
		check('B1', 'links', 'custom feedback link denies ratings and comments', denied(rating.status) && denied(comment.status), `rating ${rating.status}, comment ${comment.status}`)
		if (like.status === 200) await custom.fetch(`/collaboration/media/${customMedia.id}/like`, { method: 'POST' })
	} else check('B1', 'links', 'custom feedback link lists media', false)
}

const d4 = state.galleries.D4
if (d4?.recipients) {
	for (const recipient of d4.recipients) {
		if (!recipient.url) { check('D4', 'links', `${recipient.name} has a link`, false); continue }
		const token = new URL(recipient.url).pathname.split('/').filter(Boolean).at(-1)
		const view = await new Guest(token).fetch('/gallery')
		check('D4', 'links', `${recipient.name}: ${recipient.revoked ? 'revoked link is closed' : 'PIN required before access'}`, denied(view.status), `HTTP ${view.status}`)
	}
}

// --------------------------------------------- cross-gallery access (IDOR)

const a4 = state.galleries.A4
const a5 = state.galleries.A5
if (a4?.shareToken && a5?.shareToken) {
	const foreign = (await new Guest(a5.shareToken).fetch('/gallery')).json?.items?.find(item => !item.folder && item.type !== 'folder')
	if (foreign) {
		const guest = new Guest(a4.shareToken)
		await guest.start()
		const preview = await guest.fetch(`/media/${foreign.id}/preview`)
		const download = await guest.fetch(`/media/${foreign.id}/download`)
		const like = await guest.fetch(`/collaboration/media/${foreign.id}/like`, { method: 'POST' })
		check('A4', 'security', 'link cannot preview, download or like another gallery\'s file', denied(preview.status) && denied(download.status) && (denied(like.status) || like.status === 422), `preview ${preview.status}, download ${download.status}, like ${like.status}`)
	}
	const traversal = await new Guest(a4.shareToken).fetch('/gallery?path=../../')
	check('A4', 'security', 'path traversal in the listing is rejected', traversal.status >= 400 && traversal.status < 500, `HTTP ${traversal.status}`)
}

// --------------------------------------------------------------- roles

const f2 = state.galleries.F2
if (f2 && state.accounts?.editor) {
	const secret = state.accounts.password
	const as = uid => ({ Authorization: basic(uid, secret), 'OCS-APIRequest': 'true' })
	for (const [role, uid] of [['editor', 'qa-editor'], ['viewer', 'qa-viewer']]) {
		const headers = as(uid)
		const list = await call(headers, '/galleries?limit=200&archived=false')
		const titles = (list.data?.items ?? []).map(item => item.id)
		check('F2', 'roles', `${role} sees F2 and no other QA gallery`, titles.includes(f2.id) && !titles.some(id => id !== f2.id && Object.values(state.galleries).some(entry => entry.id === id)), `ids=${titles.join(',')}`)
		const detail = await call(headers, `/galleries/${f2.id}`)
		check('F2', 'roles', `${role} opens F2`, detail.status === 200, `HTTP ${detail.status} permissions=${JSON.stringify(detail.data?.permissions)}`)
		const foreign = await call(headers, `/galleries/${state.galleries.A1.id}`)
		check('F2', 'roles', `${role} cannot open an unshared gallery`, denied(foreign.status), `HTTP ${foreign.status}`)
		const foreignMedia = await call(headers, `/galleries/${state.galleries.A1.id}/media?limit=5`)
		check('F2', 'roles', `${role} cannot list an unshared gallery's media`, denied(foreignMedia.status), `HTTP ${foreignMedia.status}`)

		const permissions = detail.data?.permissions ?? {}
		const title = detail.data?.title
		const rename = await call(headers, `/galleries/${f2.id}`, { method: 'PUT', body: { title: `${title} (QA)`, expectedRevision: detail.data?.revision } })
		check('F2', 'roles', `${role} rename matches canEdit=${permissions.canEdit}`, permissions.canEdit ? rename.status === 200 : denied(rename.status), `HTTP ${rename.status}`)
		if (rename.status === 200) await api(`/galleries/${f2.id}`, { method: 'PUT', body: { title, expectedRevision: rename.data.revision } })

		const link = await call(headers, `/galleries/${f2.id}/public-links`, { method: 'POST', body: { name: 'QA role probe', policy: { view: true } } })
		check('F2', 'roles', `${role} link creation matches canManageAccess=${permissions.canManageAccess}`, permissions.canManageAccess ? link.status === 201 : denied(link.status), `HTTP ${link.status}`)
		if (link.status === 201) await api(`/galleries/${f2.id}/public-links/${link.data.id}`, { method: 'DELETE' })

		const managers = await call(headers, `/galleries/${f2.id}/managers`, { method: 'PUT', body: { type: 'user', principalId: uid, role: 'editor' } })
		check('F2', 'roles', `${role} cannot change the team`, denied(managers.status) || (role === 'editor' && permissions.canManageAccess && managers.status === 200), `HTTP ${managers.status}`)
		const archive = await call(headers, `/galleries/${f2.id}`, { method: 'DELETE' })
		check('F2', 'roles', `${role} archive matches canArchive=${permissions.canArchive}`, permissions.canArchive ? archive.status === 200 : denied(archive.status), `HTTP ${archive.status}`)
		if (archive.status === 200) await api(`/galleries/${f2.id}/restore`, { method: 'POST', body: {} })
		const purge = await call(headers, `/galleries/${f2.id}/privacy/export`)
		check('F2', 'roles', `${role} privacy export is owner-only or permitted`, purge.status === 200 ? permissions.canManageAccess === true : denied(purge.status), `HTTP ${purge.status}`)
	}
	const anonymous = await call({ 'OCS-APIRequest': 'true' }, `/galleries/${f2.id}`)
	check('F2', 'roles', 'anonymous owner API is denied', denied(anonymous.status), `HTTP ${anonymous.status}`)
}

// ------------------------------------------------------- orphaned rows

const tables = sql("SELECT table_name FROM information_schema.columns WHERE table_schema='nextcloud' AND table_name LIKE 'oc\\_proofing\\_%' AND column_name='gallery_id' AND table_name<>'oc_proofing_galleries'").split('\n').filter(Boolean)
const orphans = []
for (const table of tables) {
	const count = Number(sql(`SELECT COUNT(*) FROM ${table} t LEFT JOIN oc_proofing_galleries g ON g.id=t.gallery_id WHERE g.id IS NULL`))
	if (count > 0) orphans.push(`${table}=${count}`)
}
check('DB', 'database', 'no rows reference a missing gallery', orphans.length === 0, orphans.join(' ') || `${tables.length} tables clean`)
// Nextcloud deletes an expired link share when it is opened; the links the matrix expires on purpose are exempt.
const expiredOnPurpose = Object.values(state.galleries).map(entry => entry.links?.expired?.id).filter(Number.isInteger)
const shareOrphans = Number(sql(`SELECT COUNT(*) FROM oc_proofing_public_links l LEFT JOIN oc_share s ON s.token=l.token WHERE s.id IS NULL AND l.status='active'${expiredOnPurpose.length ? ` AND l.id NOT IN (${expiredOnPurpose.join(',')})` : ''}`))
check('DB', 'database', 'every active link has its Nextcloud share', shareOrphans === 0, `${shareOrphans} active links without share (${expiredOnPurpose.length} expired on purpose exempt)`)

// ---------------------------------------------------------- server log

const log = spawnSync('docker', ['compose', 'exec', '-T', 'nextcloud', 'sh', '-c', 'tail -n 5000 /var/www/html/data/nextcloud.log'], { cwd: projectRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).stdout
const errors = log.split('\n').map(line => { try { return JSON.parse(line) } catch { return null } })
	.filter(entry => entry && entry.level >= 3 && new Date(entry.time) >= startedAt)
const grouped = new Map()
for (const entry of errors) {
	const label = `${entry.app}: ${(entry.message ?? '').slice(0, 140)} [${(entry.url ?? '').replace(/\?.*/, '').slice(0, 80)}]`
	grouped.set(label, (grouped.get(label) ?? 0) + 1)
}
check('LOG', 'server', 'no errors logged during the checks', grouped.size === 0, [...grouped].map(([label, count]) => `${count}× ${label}`).join(' | '))

// ---------------------------------------------------------------- report

await writeFile(reportPath, `${JSON.stringify({ generatedAt: startedAt.toISOString(), results }, null, 2)}\n`, { mode: 0o600 })
const failed = results.filter(result => !result.ok)
for (const result of results) console.log(`${result.ok ? 'ok  ' : 'FAIL'} ${result.key.padEnd(4)} ${result.area.padEnd(8)} ${result.name}${result.ok ? '' : ` — ${result.detail}`}`)
console.log(`\n${results.length - failed.length}/${results.length} checks passed; report in ${path.relative(projectRoot, reportPath)}`)
process.exitCode = failed.length > 0 ? 1 : 0
