#!/usr/bin/env node
// Seeds the local Docker stack with one "QA ·" gallery for every gallery kind
// and lifecycle state, so a person can click through the whole matrix and
// scripted checks can compare each gallery with its expected state.
//
//   node scripts/qa-matrix-seed.mjs            # create the matrix
//   node scripts/qa-matrix-seed.mjs --only A5  # create selected entries (comma-separated)
//
// The map from matrix key to gallery ID, links and guest credentials is written
// to .local/qa-matrix.json. Remove the galleries again with
//
//   node scripts/e2e-cleanup.mjs --ids <ids from .local/qa-matrix.json>
//
// and delete the admin folder QA-Matrix/ in Files; the cleanup script only
// removes folders that the E2E suite creates.
//
// Some states cannot be reached through the API on purpose (expired links,
// overdue reviews, legacy workflow states). The script reaches them with
// narrowly scoped SQL updates against the local database; every such
// shortcut is marked "SQL:" below. Only loopback hosts are accepted.

import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { decodeXml } from './lib/xml.mjs'

const projectRoot = path.resolve(import.meta.dirname, '..')
const baseURL = new URL(process.env.NEXTCLOUD_URL ?? 'http://127.0.0.1:8080')
const username = process.env.QA_ADMIN_USER ?? 'admin'
const password = process.env.QA_ADMIN_PASSWORD ?? 'admin'
const assetRoot = path.join(projectRoot, process.env.QA_ASSET_DIR ?? '.local/test-assets')
const videoFixture = path.join(projectRoot, 'tests/e2e/fixtures/count-video.mp4')
const statePath = path.join(projectRoot, '.local/qa-matrix.json')
const rootFolder = 'QA-Matrix'
const prefix = 'QA · '
const teamPassword = process.env.QA_TEAM_PASSWORD ?? 'QA-Team-Local-2026!'
const linkPassword = 'QA-Link-2026!'
const database = {
	name: process.env.MYSQL_DATABASE ?? 'nextcloud',
	user: process.env.MYSQL_USER ?? 'nextcloud',
	password: process.env.MYSQL_PASSWORD ?? 'nextcloud',
}

if (!['127.0.0.1', 'localhost', '::1'].includes(baseURL.hostname)) {
	throw new Error(`Refusing to seed non-loopback host: ${baseURL.hostname}`)
}

const onlyArgument = process.argv.indexOf('--only')
const only = onlyArgument > -1 ? new Set(process.argv[onlyArgument + 1].split(',').map(key => key.trim().toUpperCase())) : null

const basic = (user, secret) => `Basic ${Buffer.from(`${user}:${secret}`).toString('base64')}`
const ownerHeaders = { Authorization: basic(username, password), 'OCS-APIRequest': 'true' }
const day = 86400
const now = Math.floor(Date.now() / 1000)
const isoDate = (offsetDays) => new Date((now + offsetDays * day) * 1000).toISOString().slice(0, 10)

// ---------------------------------------------------------------- transport

async function request(target, options = {}) {
	const response = await fetch(target, options)
	if (!response.ok && !options.accept?.includes(response.status)) {
		const detail = await response.text()
		throw new Error(`${options.method ?? 'GET'} ${target} failed (${response.status}): ${detail.slice(0, 600)}`)
	}
	return response
}

function apiClient(headers, version = 'v1') {
	return async (pathname, options = {}) => {
		const target = new URL(`/ocs/v2.php/apps/proofing_gallery/api/${version}${pathname}${pathname.includes('?') ? '&' : '?'}format=json`, baseURL)
		const body = options.body === undefined ? undefined : JSON.stringify(options.body)
		const response = await request(target, { ...options, body, headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers })
		if (response.status === 204) return null
		const json = await response.json()
		return json?.ocs?.data ?? json
	}
}

const api = apiClient(ownerHeaders)
const apiV2 = apiClient(ownerHeaders, 'v2')

function davUrl(parts) {
	return new URL(`/remote.php/dav/files/${encodeURIComponent(username)}/${parts.map(encodeURIComponent).join('/')}`, baseURL)
}

async function ensureCollection(parts) {
	for (let index = 1; index <= parts.length; index++) {
		await request(davUrl(parts.slice(0, index)), { method: 'MKCOL', headers: ownerHeaders, accept: [405] })
	}
}

async function folderEntries(parts) {
	const response = await request(davUrl(parts), {
		method: 'PROPFIND',
		headers: { ...ownerHeaders, Depth: '1', 'Content-Type': 'application/xml' },
		body: '<?xml version="1.0"?><d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><d:displayname/><d:resourcetype/><oc:fileid/></d:prop></d:propfind>',
	})
	const xml = await response.text()
	return [...xml.matchAll(/<(?:d:)?response>([\s\S]*?)<\/(?:d:)?response>/g)].map(([, block]) => ({
		name: decodeXml(block.match(/<(?:d:)?displayname>([\s\S]*?)<\/(?:d:)?displayname>/)?.[1] ?? ''),
		fileId: Number(block.match(/<(?:oc:)?fileid>(\d+)<\/(?:oc:)?fileid>/)?.[1] ?? 0),
		collection: /<(?:d:)?collection\s*\/?\s*>/.test(block),
	})).filter(entry => entry.fileId > 0)
}

function docker(args, input) {
	const result = spawnSync('docker', ['compose', ...args], { cwd: projectRoot, encoding: 'utf8', input })
	if (result.status !== 0) throw new Error(`docker compose ${args.slice(0, 4).join(' ')} failed: ${(result.stderr || result.stdout).trim()}`)
	return result.stdout.trim()
}

function occ(args, env = {}) {
	return docker(['exec', '-T', ...Object.entries(env).flatMap(([key, value]) => ['-e', `${key}=${value}`]), '--user', 'www-data', 'nextcloud', 'php', 'occ', ...args])
}

function sql(statement) {
	return docker(['exec', '-T', 'db', 'mariadb', '-N', `-u${database.user}`, `-p${database.password}`, database.name], statement)
}

/** A public visitor with its own cookie jar and review nonce. */
class Guest {
	constructor(token, displayName) {
		this.endpoint = new URL(`/index.php/apps/proofing_gallery/public/${token}`, baseURL).href
		this.displayName = displayName
		this.cookies = new Map()
		this.nonce = null
	}

	async fetch(pathname, options = {}) {
		const headers = { ...(options.headers ?? {}), Cookie: [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; ') }
		if (this.nonce) headers['X-Proofing-Nonce'] = this.nonce
		let body = options.body
		if (body !== undefined && !(body instanceof Uint8Array)) {
			body = JSON.stringify(body)
			headers['Content-Type'] = 'application/json'
		}
		const response = await request(`${this.endpoint}${pathname}`, { ...options, headers, body })
		for (const cookie of response.headers.getSetCookie()) {
			const [pair] = cookie.split(';')
			const separator = pair.indexOf('=')
			this.cookies.set(pair.slice(0, separator), pair.slice(separator + 1))
		}
		return response
	}

	async json(pathname, options) {
		const response = await this.fetch(pathname, options)
		return response.status === 204 ? null : response.json()
	}

	async start() {
		const session = await this.json('/session', { method: 'POST', body: { displayName: this.displayName } })
		this.nonce = session.nonce
		return this
	}

	async media() {
		return (await this.json('/gallery')).items.filter(item => !item.isFolder && item.type !== 'folder')
	}
}

// ------------------------------------------------------------------ fixtures

const images = (await readdir(assetRoot, { recursive: true }))
	.filter(file => /\.(webp|jpe?g|png)$/i.test(file))
	.sort()
	.map(file => path.join(assetRoot, file))
if (images.length < 12) throw new Error(`Expected at least 12 test images below ${assetRoot}, found ${images.length}`)
if (!existsSync(videoFixture)) throw new Error(`Missing video fixture ${videoFixture}`)

let imageCursor = 0
/** Next n images, cycling through the asset library so neighbouring galleries look different. */
function nextImages(count) {
	return Array.from({ length: count }, () => images[imageCursor++ % images.length])
}

const mimeTypes = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4' }

async function putFile(parts, file, name = path.basename(file)) {
	await request(davUrl([...parts, name]), {
		method: 'PUT',
		headers: { ...ownerHeaders, 'Content-Type': mimeTypes[path.extname(file).toLowerCase()] ?? 'application/octet-stream' },
		body: await readFile(file),
	})
}

/**
 * Creates QA-Matrix/<folder> with the given layout ({ '': files, 'Sub': files })
 * and returns the root folder id plus every media file id by relative path.
 */
async function seedFolder(folder, layout) {
	const root = [rootFolder, folder]
	await ensureCollection(root)
	const existing = await folderEntries(root)
	if (existing.some(entry => !entry.collection || entry.name !== folder)) {
		throw new Error(`${rootFolder}/${folder} already has content; remove it before seeding again`)
	}
	const files = new Map()
	for (const [subfolder, sources] of Object.entries(layout)) {
		const parts = subfolder === '' ? root : [...root, ...subfolder.split('/')]
		await ensureCollection(parts)
		for (const [index, source] of sources.entries()) {
			const name = `${String(index + 1).padStart(2, '0')}-${path.basename(source)}`
			await putFile(parts, source, name)
		}
		for (const entry of await folderEntries(parts)) {
			if (!entry.collection) files.set(subfolder === '' ? entry.name : `${subfolder}/${entry.name}`, entry.fileId)
		}
	}
	const folderId = (await folderEntries([rootFolder])).find(entry => entry.collection && entry.name === folder)?.fileId
	if (!folderId) throw new Error(`Folder ${folder} was not indexed`)
	return { folderId, files }
}

// ------------------------------------------------------------------- helpers

const reviewAll = { likes: true, colors: true, comments: true, annotations: true, selections: true, ratings: true, pick: true }
const fullPolicy = { view: true, ...reviewAll, upload: false, export: false, metadata: false, downloadScope: 'none' }

async function createGallery(title, { folderId = null, purpose = 'custom', settings = {}, deliveryMode = 'standard', sourceMode = 'existing' }) {
	return api('/projects', {
		method: 'POST',
		body: { title: `${prefix}${title}`, purpose, sourceMode, folderId, settings, designPreset: { mode: 'inherit' }, deliveryMode },
	})
}

async function current(gallery) {
	return api(`/galleries/${gallery.id}`)
}

async function publish(gallery, options = {}) {
	const fresh = await current(gallery)
	return (await api(`/galleries/${gallery.id}/publish`, { method: 'POST', body: { expectedRevision: fresh.revision, ...options } })).gallery
}

async function indexMedia(gallery) {
	await api(`/galleries/${gallery.id}/media/index`, { method: 'POST', body: {} })
}

async function ownerRatings(gallery, fileIds, ratings) {
	await indexMedia(gallery)
	const state = await api(`/galleries/${gallery.id}/media/cull?${fileIds.map(id => `fileIds[]=${id}`).join('&')}`)
	const revisions = new Map(state.items.map(item => [item.fileId, item.revision]))
	await api(`/galleries/${gallery.id}/media/cull/batch`, {
		method: 'POST',
		body: { items: fileIds.map((fileId, index) => ({ fileId, expectedRevision: revisions.get(fileId) ?? 0, rating: ratings[index % ratings.length], color: 'none', pick: 'none' })) },
	})
}

function tokenOf(url) {
	return new URL(url).pathname.split('/').filter(Boolean).at(-1)
}

async function primaryLink(gallery) {
	return (await api(`/galleries/${gallery.id}/public-links`)).items.find(link => link.primary)
}

/** Likes, stars, colours, comments, an annotation and a saved selection from two guests. */
async function clientFeedback(token, { selection = true } = {}) {
	const anna = await new Guest(token, 'Anna Beispiel').start()
	const ben = await new Guest(token, 'Ben Muster').start()
	const media = await anna.media()
	if (media.length < 4) throw new Error(`Expected at least four public media items, found ${media.length}`)
	const [first, second, third, fourth] = media
	await anna.fetch(`/collaboration/media/${first.id}/like`, { method: 'POST' })
	await ben.fetch(`/collaboration/media/${first.id}/like`, { method: 'POST' })
	await anna.fetch(`/collaboration/media/${second.id}/rating`, { method: 'PUT', body: { rating: 5, pick: 'pick' } })
	await ben.fetch(`/collaboration/media/${third.id}/rating`, { method: 'PUT', body: { rating: 2, pick: 'reject' } })
	await anna.fetch(`/collaboration/media/${second.id}/color`, { method: 'PUT', body: { value: 'Favorite' } })
	await ben.fetch(`/collaboration/media/${fourth.id}/color`, { method: 'PUT', body: { value: 'Needs changes' } })
	await anna.fetch(`/collaboration/media/${first.id}/comments`, { method: 'POST', body: { body: 'Bitte etwas wärmer im Ton.' } })
	await ben.fetch(`/collaboration/media/${third.id}/comments`, { method: 'POST', body: { body: 'Hier stört der Laternenmast.', annotation: { x: 6200, y: 3100, width: 1200, height: 2000 } } })
	let selectionId = null
	if (selection) {
		selectionId = (await anna.json('/collaboration/selections', { method: 'POST', body: { name: 'Annas Favoriten', message: 'Diese drei bitte fürs Album.', fileIds: [first.id, second.id, fourth.id] } })).id
	}
	return { media, selectionId, guests: [anna, ben] }
}

/** Converts an image to JPEG with the local ffmpeg. */
function jpeg(file) {
	const result = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'image2', '-c:v', 'mjpeg', '-q:v', '3', 'pipe:1'], { maxBuffer: 64 * 1024 * 1024 })
	if (result.status !== 0) throw new Error(`ffmpeg could not convert ${file}: ${result.stderr}`)
	return result.stdout
}

async function appPassword(name) {
	return occ(['user:auth-tokens:add', username, '--password-from-env', `--name=${name}`, '--no-interaction'], { NC_PASS: password }).split('\n').at(-1).trim()
}

function ensureUser(uid, displayName) {
	const exists = spawnSync('docker', ['compose', 'exec', '-T', '--user', 'www-data', 'nextcloud', 'php', 'occ', 'user:info', uid], { cwd: projectRoot, encoding: 'utf8' }).status === 0
	if (!exists) occ(['user:add', '--password-from-env', `--display-name=${displayName}`, uid], { OC_PASS: teamPassword })
	return { uid, created: !exists }
}

// --------------------------------------------------------------- the matrix

const state = { schemaVersion: 1, baseURL: baseURL.origin, username, generatedAt: new Date().toISOString(), galleries: {}, accounts: {}, notes: [] }
const record = (key, gallery, extra = {}) => {
	state.galleries[key] = { id: gallery.id, title: gallery.title, status: gallery.status, workflowState: gallery.workflowState, shareToken: gallery.shareToken ?? null, publicURL: gallery.shareToken ? new URL(`/s/${gallery.shareToken}`, baseURL).href : null, ...extra }
	console.log(`${key.padEnd(4)} ${String(gallery.id).padEnd(6)} ${gallery.title}`)
}

const matrix = {
	async A1() {
		const { folderId } = await seedFolder('A1 Entwurf eigene Einrichtung', { '': [...nextImages(5), videoFixture] })
		const gallery = await createGallery('A1 Entwurf · Eigene Einrichtung/Abstimmung', { folderId, purpose: 'custom', settings: { mode: 'collaboration', review: reviewAll } })
		record('A1', await current(gallery), { expected: { phase: 'draft' } })
	},
	async A2() {
		const { folderId } = await seedFolder('A2 Entwurf leer', { '': [] })
		const gallery = await createGallery('A2 Entwurf leer · Showcase', { folderId, purpose: 'showcase', settings: { mode: 'presentation' } })
		record('A2', await current(gallery), { expected: { phase: 'draft', readinessBlocked: true } })
	},
	async A3() {
		const { folderId } = await seedFolder('A3 In Vorbereitung', { '': nextImages(6) })
		const gallery = await createGallery('A3 In Vorbereitung · Auswahl', { folderId, purpose: 'selection', settings: { mode: 'collaboration', review: { selections: true, likes: true } } })
		await publish(gallery)
		// SQL: publishing always moves to workflow_state=live. "preparing" on a
		// published gallery only exists for rows that predate migration 000109,
		// so the legacy state is simulated here.
		sql(`UPDATE oc_proofing_galleries SET workflow_state='preparing' WHERE id=${gallery.id}`)
		state.notes.push('A3: published+preparing is only reachable for galleries created before migration Version000109Date20260731; simulated via SQL.')
		record('A3', await current(gallery), { expected: { phase: 'preparing' } })
	},
	async A4() {
		const { folderId } = await seedFolder('A4 Bei Kunden', { '': nextImages(4), 'Trauung': nextImages(3), 'Feier/Abend': [...nextImages(3), videoFixture] })
		const gallery = await createGallery('A4 Beim Kunden · Showcase mit Downloads', {
			folderId, purpose: 'showcase',
			settings: { mode: 'presentation', navigation: { recursive: true }, delivery: { downloadScope: 'all', contactSheet: true } },
		})
		const published = await publish(gallery, { downloadScope: 'all' })
		record('A4', published, { expected: { phase: 'shared' } })
	},
	async A5() {
		const { folderId } = await seedFolder('A5 Kunde hat reagiert Proofing', { '': nextImages(8) })
		const gallery = await createGallery('A5 Kunde hat reagiert · Proofing', { folderId, purpose: 'proofing', settings: { mode: 'collaboration', review: reviewAll } })
		const published = await publish(gallery)
		const feedback = await clientFeedback(published.shareToken)
		record('A5', await current(gallery), { selectionId: feedback.selectionId, expected: { phase: 'responded', attention: ['selections'] } })
	},
	async A6() {
		const { folderId } = await seedFolder('A6 Kunde hat reagiert Uploads', { '': nextImages(3) })
		const gallery = await createGallery('A6 Kunde hat reagiert · Gast-Uploads', { folderId, purpose: 'uploads', settings: { mode: 'collaboration', delivery: { guestUploads: true, downloadScope: 'none' } } })
		const published = await publish(gallery)
		const guest = await new Guest(published.shareToken, 'Carla Gast').start()
		for (const file of nextImages(2)) {
			const body = await readFile(file)
			const upload = await guest.json('/uploads', { method: 'POST', body: { filename: `gast-${path.basename(file)}`, mimeType: mimeTypes[path.extname(file).toLowerCase()], size: body.length } })
			await guest.fetch(`/uploads/${upload.id}/chunks/0`, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: new Uint8Array(body) })
			await guest.fetch(`/uploads/${upload.id}/finalize`, { method: 'POST' })
		}
		record('A6', await current(gallery), { expected: { phase: 'responded', attention: ['uploads'] } })
	},
	async A7() {
		const { folderId } = await seedFolder('A7 Abgeschlossen', { '': nextImages(6) })
		const gallery = await createGallery('A7 Abgeschlossen · Auslieferung', { folderId, purpose: 'delivery', settings: { mode: 'presentation', delivery: { downloadScope: 'all' } } })
		await publish(gallery, { downloadScope: 'all' })
		await api(`/galleries/${gallery.id}/complete`, { method: 'POST', body: {} })
		record('A7', await current(gallery), { expected: { phase: 'completed' } })
	},
	async A8() {
		const { folderId } = await seedFolder('A8 Archiviert', { '': nextImages(6) })
		const gallery = await createGallery('A8 Archiviert · mit Kundendaten', { folderId, purpose: 'proofing', settings: { mode: 'collaboration', review: reviewAll } })
		const published = await publish(gallery)
		await clientFeedback(published.shareToken)
		await api(`/galleries/${gallery.id}/complete`, { method: 'POST', body: {} })
		// DELETE on a gallery archives it; nothing is removed.
		await api(`/galleries/${gallery.id}`, { method: 'DELETE' })
		record('A8', await current(gallery), { expected: { phase: 'archived' } })
	},
	async A9() {
		const { folderId } = await seedFolder('A9 Freigabe beendet', { '': nextImages(5) })
		const gallery = await createGallery('A9 Freigabe beendet · Showcase', { folderId, purpose: 'showcase', settings: { mode: 'presentation' } })
		const published = await publish(gallery)
		await api(`/galleries/${gallery.id}/publish`, { method: 'DELETE' })
		record('A9', await current(gallery), { formerToken: published.shareToken, expected: { phase: 'draft', revoked: true, formerTokenDenied: true } })
	},
	async B1() {
		const { folderId, files } = await seedFolder('B1 Mehrere Links', { '': nextImages(6), 'Teil 2': nextImages(4) })
		const gallery = await createGallery('B1 Beim Kunden · mehrere Links', { folderId, purpose: 'proofing', settings: { mode: 'collaboration', navigation: { recursive: true }, review: reviewAll } })
		const published = await publish(gallery)
		const topLevel = [...files].filter(([name]) => !name.includes('/')).map(([, id]) => id)
		await ownerRatings(gallery, topLevel, [5, 4, 3, 2, 1, 0])
		const base = { startPath: '', allowedRoots: [], viewMode: 'recursive', groupDepth: 0, minOwnerRating: 0, publicLocale: 'de' }
		const create = (name, overrides) => api(`/galleries/${gallery.id}/public-links`, { method: 'POST', body: { ...base, name, policy: fullPolicy, ...overrides } })
		const links = {
			password: await create('Mit Passwort', { password: linkPassword }),
			expired: await create('Abgelaufen', { expiresAt: isoDate(10) }),
			expiringSoon: await create('Läuft bald ab', { expiresAt: isoDate(2) }),
			startFolder: await create('Startordner Teil 2', { startPath: 'Teil 2', viewMode: 'folder' }),
			minRating: await create('Nur ab 3 Sternen', { minOwnerRating: 3, viewMode: 'folder' }),
			customFeedback: await create('Nur Likes (eigene Rechte)', { feedbackPolicyMode: 'custom', policy: { view: true, likes: true, colors: false, comments: false, annotations: false, selections: false, ratings: false, pick: false, upload: false, export: false, metadata: false, downloadScope: 'none' } }),
		}
		// SQL: Nextcloud refuses past expiry dates, so the share is moved into the past afterwards.
		sql(`UPDATE oc_share SET expiration='${isoDate(-3)} 00:00:00' WHERE token='${tokenOf(links.expired.url)}' AND share_type=3`)
		record('B1', await current(gallery), {
			primaryToken: published.shareToken,
			links: Object.fromEntries(Object.entries(links).map(([key, link]) => [key, { id: link.id, token: tokenOf(link.url), url: link.url }])),
			linkPassword,
			expected: { phase: 'shared', attention: ['expiring'], denied: ['expired'], passwordRequired: ['password'], minRatingCount: 3, startFolder: 'Teil 2' },
		})
	},
	async B2() {
		const { folderId } = await seedFolder('B2 Pruefrunden', { '': nextImages(6) })
		const gallery = await createGallery('B2 Prüfrunde abgeschickt + überfällig', { folderId, purpose: 'selection', settings: { mode: 'collaboration', review: reviewAll } })
		await publish(gallery)
		const review = (name, due) => api(`/galleries/${gallery.id}/public-links`, { method: 'POST', body: { name, policy: fullPolicy, startPath: '', allowedRoots: [], viewMode: 'folder', groupDepth: 0, minOwnerRating: 0, publicLocale: 'de', reviewEnabled: true, reviewDueDate: due, reviewSelectionMinimum: 1, reviewSelectionMaximum: 3 } })
		const submitted = await review('Prüfrunde Brautpaar', isoDate(5))
		const overdue = await review('Prüfrunde Eltern', isoDate(5))
		const guest = await new Guest(tokenOf(submitted.url), 'Dana Braut').start()
		const media = await guest.media()
		await guest.json('/collaboration/selections', { method: 'POST', body: { name: 'Unsere Auswahl', message: '', fileIds: media.slice(0, 2).map(item => item.id) } })
		await guest.fetch('/review/submit', { method: 'POST' })
		// SQL: due dates in the past are rejected on save; move the open round's due date back.
		sql(`UPDATE oc_proofing_public_links SET review_due_date='${isoDate(-4)}' WHERE id=${overdue.id}`)
		sql(`UPDATE oc_proofing_review_rounds SET due_date='${isoDate(-4)}' WHERE public_link_id=${overdue.id} AND status='awaiting_feedback'`)
		record('B2', await current(gallery), {
			links: { submitted: { id: submitted.id, token: tokenOf(submitted.url) }, overdue: { id: overdue.id, token: tokenOf(overdue.url) } },
			expected: { phase: 'responded', attention: ['reviews', 'overdue'] },
		})
	},
	async C1() {
		const north = await seedFolder('C Quelle Nord', { '': nextImages(4) })
		const south = await seedFolder('C Quelle Sued', { '': nextImages(4) })
		const sourceNorth = await createGallery('C Quelle Nord (Hilfsgalerie)', { folderId: north.folderId, purpose: 'showcase', settings: { mode: 'presentation' } })
		const sourceSouth = await createGallery('C Quelle Süd (Hilfsgalerie)', { folderId: south.folderId, purpose: 'showcase', settings: { mode: 'presentation' } })
		state.sources = { north: { gallery: sourceNorth.id, files: [...north.files.values()], folder: 'C Quelle Nord' }, south: { gallery: sourceSouth.id, files: [...south.files.values()], folder: 'C Quelle Sued' } }
		record('C0N', await current(sourceNorth), { helper: true, expected: { phase: 'draft' } })
		record('C0S', await current(sourceSouth), { helper: true, expected: { phase: 'draft' } })
		const collection = await collectionFrom('C1 Collection Entwurf · zwei Quellordner', [[sourceNorth.id, north.files], [sourceSouth.id, south.files]])
		// The count drops to 5 once C3 removes its source file.
		record('C1', await current(collection), { expected: { phase: 'draft', sourceType: 'collection', mediaCount: 6 } })
	},
	async C2() {
		const sources = await requireSources()
		const collection = await collectionFrom('C2 Collection beim Kunden · mit Feedback', sources, { purpose: 'proofing', settings: { mode: 'collaboration', review: reviewAll } })
		const published = await publish(collection)
		await clientFeedback(published.shareToken, { selection: true })
		record('C2', await current(collection), { expected: { phase: 'responded', attention: ['selections'] } })
	},
	async C3() {
		const sources = await requireSources()
		const collection = await collectionFrom('C3 Collection eingeschränkt · Quelldatei gelöscht', sources)
		await publish(collection)
		const removed = (await folderEntries([rootFolder, state.sources.north.folder])).find(entry => !entry.collection)
		await request(davUrl([rootFolder, state.sources.north.folder, removed.name]), { method: 'DELETE', headers: ownerHeaders })
		state.notes.push(`C3: deleted ${state.sources.north.folder}/${removed.name} (file ${removed.fileId}) from the source; C1 and C2 lose it too.`)
		record('C3', await current(collection), { removedFileId: removed.fileId, expected: { phase: 'shared', sourceStatus: 'degraded' } })
	},
	async D1() {
		const gallery = await eventGallery('D1 Event · Einrichtung offen')
		const setup = await apiV2(`/galleries/${gallery.id}/event/setup`)
		await apiV2(`/galleries/${gallery.id}/event/setup`, { method: 'PUT', body: { expectedRevision: setup.revision, setup: { ...eventSetup(setup, 'none'), currentStep: 'recipients' } } })
		record('D1', await current(gallery), { expected: { phase: 'draft', eventStep: 'recipients' } })
	},
	async D2() {
		const gallery = await eventGallery('D2 Event · Links vorbereitet, nicht freigegeben')
		await deliverEvent(gallery, 'draft')
		record('D2', await current(gallery), { expected: { phase: 'draft', wave: 'draft' } })
	},
	async D3() {
		const gallery = await eventGallery('D3 Event · Auslieferung geplant')
		await deliverEvent(gallery, 'schedule', `${isoDate(3)}T09:00:00`)
		record('D3', await current(gallery), { expected: { wave: 'scheduled' } })
	},
	async D4() {
		const gallery = await eventGallery('D4 Event · freigegeben')
		const result = await deliverEvent(gallery, 'now')
		const recipients = (await apiV2(`/galleries/${gallery.id}/event/recipients?limit=50`)).items
		const revoked = recipients.find(recipient => recipient.name === 'Emil Läufer')
		await apiV2(`/galleries/${gallery.id}/event/recipients/${revoked.id}/revoke`, { method: 'POST', body: {} })
		record('D4', await current(gallery), {
			recipients: recipients.map(recipient => ({ id: recipient.id, name: recipient.name, url: recipient.link?.url ?? null, revoked: recipient.id === revoked.id })),
			pins: Object.fromEntries(eventRecipients.map(recipient => [recipient.name, recipient.pin])),
			waveId: result.waveId,
			expected: { phase: 'shared', wave: 'released', revokedDenied: true },
		})
	},
	async E1() {
		const connection = await kiosk('E1 Fotobox ohne Fotos')
		record('E1', await current(connection.gallery), { expected: { phase: 'shared', mediaCount: 0 } })
	},
	async E2() {
		const connection = await kiosk('E2 Fotobox aktiv mit Live Push')
		const kioskHeaders = { Authorization: basic(username, connection.appPassword) }
		// The photo booth endpoint accepts JPEG only.
		for (const file of nextImages(3)) {
			await request(connection.upload.urlTemplate.replace('PHOTO_ID', randomUUID()), { method: 'PUT', headers: { ...kioskHeaders, 'OCS-APIRequest': 'true', 'Content-Type': 'image/jpeg' }, body: jpeg(file) })
		}
		const credential = await api(`/galleries/${connection.gallery.id}/live-push`, { method: 'POST', body: { label: 'QA Kamera', path: '' } })
		const pushed = nextImages(1)[0]
		const ingress = await fetch(new URL(`/apps/proofing_gallery/live-push/upload?filename=${encodeURIComponent(`live-${path.basename(pushed)}`)}`, baseURL), {
			method: 'PUT', headers: { Authorization: `Bearer ${credential.token}`, 'Content-Type': mimeTypes[path.extname(pushed).toLowerCase()] }, body: await readFile(pushed),
		})
		// Before pg-oe2u the ingress used HTTP Basic, which Nextcloud core rejects with 401.
		if (ingress.status !== 201) state.notes.push(`E2: Live Push upload answered ${ingress.status} (see pg-oe2u); credential ${credential.id} stays configured.`)
		record('E2', await current(connection.gallery), { livePushCredentialId: credential.id, livePushUpload: ingress.status, expected: { phase: 'shared', mediaCountAtLeast: ingress.status === 201 ? 4 : 3, livePushEnabled: true } })
	},
	async F1() {
		const { folderId } = await seedFolder('F1 Quellordner geloescht', { '': nextImages(4) })
		const gallery = await createGallery('F1 Sonderfall · Quellordner gelöscht', { folderId, purpose: 'showcase', settings: { mode: 'presentation' } })
		const published = await publish(gallery)
		await request(davUrl([rootFolder, 'F1 Quellordner geloescht']), { method: 'DELETE', headers: ownerHeaders })
		record('F1', await current(gallery), { formerToken: published.shareToken, expected: { sourceMissing: true, publicDenied: true, attention: ['source'] } })
	},
	async F2() {
		state.accounts.editor = { ...ensureUser('qa-editor', 'QA Bearbeiter'), role: 'editor' }
		state.accounts.viewer = { ...ensureUser('qa-viewer', 'QA Betrachter'), role: 'viewer' }
		state.accounts.password = teamPassword
		const { folderId } = await seedFolder('F2 Team', { '': nextImages(5) })
		const gallery = await createGallery('F2 Sonderfall · Team (Bearbeiter + Ansehen)', { folderId, purpose: 'proofing', settings: { mode: 'collaboration', review: reviewAll } })
		await api(`/galleries/${gallery.id}/managers`, { method: 'PUT', body: { type: 'user', principalId: 'qa-editor', role: 'editor' } })
		await api(`/galleries/${gallery.id}/managers`, { method: 'PUT', body: { type: 'user', principalId: 'qa-viewer', role: 'viewer' } })
		const published = await publish(gallery)
		record('F2', published, { expected: { editorCanEdit: true, viewerReadOnly: true } })
	},
	async F3() {
		const { folderId } = await seedFolder('F3 Automatik', { '': nextImages(5) })
		const gallery = await createGallery('F3 Sonderfall · Automatik geplant', {
			folderId, purpose: 'delivery',
			settings: { mode: 'collaboration', review: reviewAll, lifecycle: { enabled: true, trigger: 'fixed_date', revokeAt: isoDate(20), archiveAfterDays: 14, reminderDays: [7, 1], retentionHandoff: false } },
		})
		await publish(gallery)
		record('F3', await current(gallery), { expected: { lifecycleRevokeAt: isoDate(20) } })
	},
	async F4() {
		// Scheduling deletion of client data requires an archived gallery.
		const { folderId } = await seedFolder('F4 Loeschung geplant', { '': nextImages(5) })
		const gallery = await createGallery('F4 Sonderfall · Datenlöschung geplant (archiviert)', { folderId, purpose: 'proofing', settings: { mode: 'collaboration', review: reviewAll } })
		const published = await publish(gallery)
		await clientFeedback(published.shareToken, { selection: false })
		await api(`/galleries/${gallery.id}`, { method: 'DELETE' })
		const purge = await api(`/galleries/${gallery.id}/privacy/purge`, { method: 'POST', body: {} })
		record('F4', await current(gallery), { purgeRequestId: purge?.id ?? null, purge, expected: { phase: 'archived', purgeScheduled: true } })
	},
	async G1() {
		const { folderId, files } = await seedFolder('G1 Titelbild', { '': nextImages(6) })
		const gallery = await createGallery('G1 Inszenierung · Kinematisches Titelbild', { folderId, purpose: 'showcase', settings: { mode: 'presentation' } })
		const heroFileId = [...files.values()][2]
		await presentation(gallery, { heroSource: 'custom', heroFileId, openerStyle: 'cinematic', heroFocusX: 50, heroFocusY: 40 })
		record('G1', await publish(gallery), { heroFileId, expected: { openerStyle: 'cinematic', heroFileId } })
	},
	async G2() {
		const { folderId, files } = await seedFolder('G2 Story', { '': nextImages(7) })
		const gallery = await createGallery('G2 Inszenierung · Story-Layout', { folderId, purpose: 'showcase', settings: { mode: 'presentation' } })
		const ids = [...files.values()]
		const sections = [
			{ id: randomUUID(), title: 'Ankommen', body: 'Die ersten Minuten, bevor alle da sind.', style: 'full', mediaIds: ids.slice(0, 1) },
			{ id: randomUUID(), title: 'Begegnungen', body: 'Zwei Bilder nebeneinander, ein Absatz Text.', style: 'split', mediaIds: ids.slice(1, 3) },
			{ id: randomUUID(), title: 'Ablauf', body: 'Eine Folge von Momenten in ihrer Reihenfolge.', style: 'sequence', mediaIds: ids.slice(3, 7) },
		]
		await presentation(gallery, { layout: 'story', story: { sections, showAllMedia: true }, heroSource: 'cover' })
		record('G2', await publish(gallery), { storySections: sections.length, expected: { layout: 'story', storySections: sections.length } })
	},
}

/** Indexes the gallery's media, then patches its presentation so file-bound choices validate. */
async function presentation(gallery, changes) {
	await indexMedia(gallery)
	const fresh = await current(gallery)
	const settings = { ...fresh.settings, presentation: { ...fresh.settings.presentation, ...changes } }
	return api(`/galleries/${gallery.id}`, { method: 'PUT', body: { settings, expectedRevision: fresh.revision } })
}

// ---------------------------------------------------------- C / D / E helpers

async function collectionFrom(title, sources, options = {}) {
	const collection = await createGallery(title, { sourceMode: 'collection', purpose: options.purpose ?? 'showcase', settings: options.settings ?? { mode: 'presentation' } })
	const document = await api(`/galleries/${collection.id}/collection`)
	const items = sources.flatMap(([sourceGalleryId, files]) => [...files.values()].slice(0, 3).map(fileId => ({ sourceGalleryId, fileId })))
	await api(`/galleries/${collection.id}/collection`, { method: 'PUT', body: { revision: document.revision ?? 0, items } })
	return collection
}

async function requireSources() {
	if (!state.sources) await matrix.C1()
	// Re-read the source folders: C3 deletes a file that later collections must not reference.
	for (const source of Object.values(state.sources)) {
		source.files = (await folderEntries([rootFolder, source.folder])).filter(entry => !entry.collection).map(entry => entry.fileId)
	}
	return [[state.sources.north.gallery, state.sources.north.files], [state.sources.south.gallery, state.sources.south.files]]
}

const eventRecipients = [
	{ name: 'Clara Läuferin', folderPath: '02 Clara', email: 'clara@example.test', pin: 'QA-Clara-2026!' },
	{ name: 'Emil Läufer', folderPath: '03 Emil', email: 'emil@example.test', pin: 'QA-Emil-2026!' },
]

async function eventGallery(title) {
	const folder = title.slice(0, 2) + ' Event'
	const { folderId } = await seedFolder(folder, { '00 Alle': nextImages(3), '01 Helfer': nextImages(2), '02 Clara': nextImages(2), '03 Emil': nextImages(2), '99 Intern': [] })
	const gallery = await createGallery(title, { folderId, purpose: 'delivery', deliveryMode: 'event', settings: { mode: 'presentation', delivery: { downloadScope: 'all' } } })
	await indexMedia(gallery)
	return gallery
}

function eventSetup(setup, releaseMode, releaseAt = '') {
	const ids = new Map(setup.folders.map(folder => [folder.path, folder.id]))
	const roles = { '00 Alle': 'shared', '01 Helfer': 'group', '02 Clara': 'private', '03 Emil': 'private', '99 Intern': 'ignored' }
	return {
		currentStep: 'delivery',
		folderAssignments: Object.entries(roles).map(([folderPath, role]) => ({ folderId: ids.get(folderPath), role })),
		recipients: eventRecipients.map(recipient => ({ ...recipient, locale: 'de', folderId: ids.get(recipient.folderPath), groupFolderIds: [ids.get('01 Helfer')] })),
		delivery: { pinMode: 'manual', expiresAt: isoDate(120), releaseMode, releaseAt, sendInvitations: false },
	}
}

async function deliverEvent(gallery, releaseMode, releaseAt = '') {
	const setup = await apiV2(`/galleries/${gallery.id}/event/setup`)
	const saved = await apiV2(`/galleries/${gallery.id}/event/setup`, { method: 'PUT', body: { expectedRevision: setup.revision, setup: eventSetup(setup, releaseMode, releaseAt) } })
	await apiV2(`/galleries/${gallery.id}/event/deliver`, { method: 'POST', body: { setupRevision: saved.revision, requestKey: `qa-matrix-${gallery.id}-${releaseMode}-${Date.now()}` } })
	const expected = { draft: 'draft', schedule: 'scheduled', now: 'released' }[releaseMode]
	// A release finishes in a background job, so wait for the next cron run.
	for (let attempt = 0; attempt < 240; attempt++) {
		const wave = (await apiV2(`/galleries/${gallery.id}/event/operations`)).waves.at(-1)
		if (wave?.status === expected) return { waveId: wave.id }
		if (wave?.status === 'partial_failed') throw new Error(`Event delivery partially failed for ${gallery.title}`)
		await new Promise(resolve => setTimeout(resolve, 500))
	}
	throw new Error(`Event wave of ${gallery.title} did not reach ${expected}`)
}

let kioskSecret = null
async function kiosk(title) {
	if (!kioskSecret) {
		const tokenName = `qa-matrix-kiosk-${Date.now()}`
		kioskSecret = await appPassword(tokenName)
		state.notes.push(`Kiosk app password "${tokenName}" was created for ${username}; revoke it in the security settings when the matrix is removed.`)
	}
	const secret = kioskSecret
	await ensureCollection([rootFolder, 'E Fotobox'])
	const parentFolderId = (await folderEntries([rootFolder])).find(entry => entry.name === 'E Fotobox').fileId
	const response = await request(new URL('/ocs/v2.php/apps/proofing_gallery/api/v1/kiosk/galleries?format=json', baseURL), {
		method: 'POST',
		headers: { Authorization: basic(username, secret), 'OCS-APIRequest': 'true', 'Content-Type': 'application/json' },
		body: JSON.stringify({ eventId: `qa-${title.slice(0, 2)}-${Date.now()}`, title: `${prefix}${title}`, parentFolderId }),
	})
	return { ...(await response.json()).ocs.data, appPassword: secret }
}

// ---------------------------------------------------------------------- run

/**
 * Guest ratings and Live Push are off by default. The matrix needs them, so they
 * are switched on for the local stack and the previous values are recorded in
 * the state file (instanceFeaturesBefore) to switch them back afterwards.
 */
async function ensureInstanceFeatures() {
	const admin = await api('/admin/settings')
	const before = { guestRatings: admin.instanceSettings.features.guestRatings, livePush: admin.instanceSettings.livePush.enabled }
	if (before.guestRatings && before.livePush) return before
	await api('/admin/settings', { method: 'PUT', body: { instanceSettings: { features: { guestRatings: true }, livePush: { enabled: true } } } })
	const after = (await api('/admin/settings')).instanceSettings
	if (!after.features.guestRatings || !after.livePush.enabled || after.features.likes !== admin.instanceSettings.features.likes) throw new Error('Instance features were not patched as expected')
	return before
}

const listed = [...(await api('/galleries?limit=200&archived=false')).items, ...(await api('/galleries?limit=200&archived=true')).items]
const clash = listed.filter(item => item.title.startsWith(prefix))
if (clash.length > 0 && !only) {
	throw new Error(`${clash.length} "${prefix}" galleries already exist (IDs ${clash.map(item => item.id).join(', ')}); remove them first or use --only`)
}

if (existsSync(statePath) && only) Object.assign(state, JSON.parse(await readFile(statePath, 'utf8')), { generatedAt: state.generatedAt })
state.instanceFeaturesBefore ??= await ensureInstanceFeatures()
for (const [key, seed] of Object.entries(matrix)) {
	if (only && !only.has(key)) continue
	try {
		await seed()
	} catch (error) {
		state.notes.push(`${key} failed: ${error.message}`)
		console.error(`${key} FAILED: ${error.message}`)
	}
}

await mkdir(path.dirname(statePath), { recursive: true })
await writeFile(statePath, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 })
console.log(`\n${Object.keys(state.galleries).length} galleries recorded in ${path.relative(projectRoot, statePath)}`)
for (const note of state.notes) console.log(`note: ${note}`)
