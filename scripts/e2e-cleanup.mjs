#!/usr/bin/env node
// Removes galleries created by the E2E suite from the local Docker stack,
// together with everything they left behind: app rows, Nextcloud link shares,
// activity entries, queued jobs, source and app-managed folders, and the
// trash-bin copies of deleted fixture files.
//
// run-e2e.mjs takes a snapshot before Playwright starts and cleans up after it
// finishes. For leftovers from earlier runs, pass the galleries explicitly:
//
//   node scripts/e2e-cleanup.mjs --since-id 6700 [--dry-run]
//   node scripts/e2e-cleanup.mjs --ids 12,13,14 [--dry-run]
//
// Only the local Docker stack is touched, and only data owned by the E2E user.

import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

const user = 'admin'
const baseUrl = new URL(process.env.NEXTCLOUD_URL ?? 'http://127.0.0.1:8080')
const auth = `Basic ${Buffer.from(`${user}:${user}`).toString('base64')}`
const database = {
	name: process.env.MYSQL_DATABASE ?? 'nextcloud',
	user: process.env.MYSQL_USER ?? 'nextcloud',
	password: process.env.MYSQL_PASSWORD ?? 'nextcloud',
}

/** Top-level folders in the E2E user's home that only the suite creates. */
const testFolderPattern = /^(ProofingGallery|RegressionArchive-|Recovery-|Source-(old|new)-|ContinuousCache-|ContinuousGallery-|Dialogs8-|CollectionSource-|Sorting-|FolderSorting-|__integration-|__audit-|__mutation-recovery-)/

/** Gallery-scoped rows reached through a parent table instead of gallery_id. */
const childTables = [
	['proofing_selection_items', 'selection_id', 'proofing_selections'],
	['proofing_event_roots', 'wave_id', 'proofing_event_waves'],
	['proofing_event_roots', 'recipient_id', 'proofing_event_recipients'],
	['proofing_pin_handoffs', 'wave_id', 'proofing_event_waves'],
	['proofing_link_roots', 'public_link_id', 'proofing_public_links'],
	['proofing_notify_queue', 'subscription_id', 'proofing_notify_subs'],
	['proofing_notify_queue', 'event_id', 'proofing_events'],
]

function sql(statement) {
	const result = spawnSync('docker', [
		'compose', 'exec', '-T', 'db', 'mariadb', '-N', '-B',
		`-u${database.user}`, `-p${database.password}`, database.name,
	], { input: statement, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
	if (result.status !== 0) throw new Error(`SQL failed: ${result.stderr.trim()}\n${statement.slice(0, 400)}`)
	return result.stdout.split('\n').filter(Boolean).map(line => line.split('\t'))
}

export function column(statement) {
	return sql(statement).map(([value]) => value)
}

function list(values) {
	return values.length ? values.map(value => Number(value)).filter(Number.isFinite).join(',') : 'NULL'
}

function quote(value) {
	return `'${String(value).replaceAll('\\', '\\\\').replaceAll('\'', '\\\'')}'`
}

async function request(method, path) {
	const response = await fetch(new URL(path, baseUrl), { method, headers: { Authorization: auth, 'OCS-APIRequest': 'true' } })
	await response.body?.cancel()
	if (!response.ok && response.status !== 404) throw new Error(`${method} ${path} failed with HTTP ${response.status}`)
}

function davPath(path) {
	return `/remote.php/dav/files/${user}/${path.split('/').map(encodeURIComponent).join('/')}`
}

/** Whether the local Docker stack this script works on is running. */
export function localStackAvailable() {
	if (!['127.0.0.1', 'localhost', '::1'].includes(baseUrl.hostname)) return false
	const services = spawnSync('docker', ['compose', 'ps', '--status', 'running', '--services'], { encoding: 'utf8' })
	return services.status === 0 && services.stdout.split(/\s+/).includes('db') && services.stdout.split(/\s+/).includes('nextcloud')
}

/** Records the state before a run so that only data created by it is removed. */
export function snapshot() {
	return {
		galleryId: Number(column('SELECT COALESCE(MAX(id), 0) FROM oc_proofing_galleries')[0]),
		startedAt: Math.floor(Date.now() / 1000) - 1,
	}
}

/**
 * Removes the given galleries and their traces.
 *
 * @param {object} options
 * @param {number[]} options.galleryIds Galleries of the E2E user to remove
 * @param {number|null} [options.trashSince] Purge trash entries deleted at or after this time; null purges test-origin entries of any age
 * @param {boolean} [options.dryRun] Only report what would be removed
 */
export async function cleanup({ galleryIds, trashSince = null, dryRun = false }) {
	const galleries = column(`SELECT id FROM oc_proofing_galleries WHERE owner_uid = ${quote(user)} AND id IN (${list(galleryIds)})`)
	const ids = list(galleries)
	const kept = `SELECT folder_id FROM oc_proofing_galleries WHERE id NOT IN (${ids}) AND folder_id IS NOT NULL`
	const shares = column(`SELECT core_share_id FROM oc_proofing_public_links WHERE gallery_id IN (${ids}) AND core_share_id IN (SELECT id FROM oc_share)`)
	// Source folders are removed only when no remaining gallery uses them and
	// they are clearly test fixtures or app-managed folders, never user folders.
	const folders = sql(`SELECT DISTINCT SUBSTRING(f.path, 7) FROM oc_filecache f
		WHERE f.fileid IN (
			SELECT folder_id FROM oc_proofing_galleries WHERE id IN (${ids})
			UNION SELECT scope_anchor_id FROM oc_proofing_public_links WHERE gallery_id IN (${ids})
		) AND f.fileid NOT IN (${kept}) AND f.path LIKE 'files/%'`).map(([path]) => path)
		.filter(path => path.startsWith('.proofing-gallery/') || /^Photos\/Fotobox-[0-9a-f]+$/.test(path) || testFolderPattern.test(path.split('/')[0]))
	const storage = `(SELECT numeric_id FROM oc_storages WHERE id = ${quote(`home::${user}`)})`
	const homeFolders = column(`SELECT name FROM oc_filecache WHERE storage = ${storage} AND parent = (SELECT fileid FROM oc_filecache WHERE storage = ${storage} AND path = 'files')`)
		.filter(name => testFolderPattern.test(name))
	const removeFolders = [...new Set([...homeFolders, ...folders.filter(path => !homeFolders.some(name => path === name || path.startsWith(`${name}/`)))])]

	const summary = { galleries: galleries.length, linkShares: shares.length, folders: removeFolders.length }
	if (dryRun) {
		summary.trash = Number(column(trashQuery(trashSince, 'COUNT(*)'))[0])
		return summary
	}

	for (const id of shares) await request('DELETE', `/ocs/v2.php/apps/files_sharing/api/v1/shares/${id}?format=json`)
	// Shares whose folder is already gone cannot be removed through the API.
	if (shares.length) sql(`DELETE FROM oc_share WHERE share_type = 3 AND uid_owner = ${quote(user)} AND id IN (${list(shares)});`)
	for (const path of removeFolders) await request('DELETE', davPath(path))

	if (galleries.length) {
		const statements = ['START TRANSACTION;']
		for (const [table, key, parent] of childTables) {
			statements.push(`DELETE FROM oc_${table} WHERE ${key} IN (SELECT id FROM oc_${parent} WHERE gallery_id IN (${ids}));`)
		}
		statements.push(`DELETE FROM oc_proofing_collection_items WHERE collection_id IN (${ids});`)
		for (const table of column(`SELECT table_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name LIKE 'oc\\_proofing\\_%' AND column_name = 'gallery_id' AND table_name <> 'oc_proofing_galleries'`)) {
			statements.push(`DELETE FROM ${table} WHERE gallery_id IN (${ids});`)
		}
		statements.push(`DELETE FROM oc_proofing_galleries WHERE id IN (${ids});`)
		statements.push(`DELETE FROM oc_activity WHERE app = 'proofing_gallery' AND object_type = 'proofing_gallery' AND object_id IN (${ids});`)
		statements.push(`DELETE FROM oc_jobs WHERE class LIKE 'OCA%ProofingGallery%' AND argument REGEXP '"galleryId":(${galleries.join('|')})[,}]';`)
		statements.push('COMMIT;')
		sql(statements.join('\n'))
	}

	// Files of removed fixtures land in the trash bin; purge those copies too.
	const trash = sql(trashQuery(trashSince, 'id, timestamp'))
	for (const [name, timestamp] of trash) await request('DELETE', `/remote.php/dav/trashbin/${user}/trash/${encodeURIComponent(`${name}.d${timestamp}`)}`)
	// Entries whose files are already gone answer 404 and keep a stale row.
	if (trash.length) sql(`DELETE FROM oc_files_trash WHERE user = ${quote(user)} AND (id, timestamp) IN (${trash.map(([name, timestamp]) => `(${quote(name)}, ${Number(timestamp)})`).join(',')});`)
	summary.trash = trash.length

	sweepOrphans()
	return summary
}

/** Removes rows that point to galleries or files which no longer exist. */
function sweepOrphans() {
	const statements = []
	for (const table of column(`SELECT table_name FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name LIKE 'oc\\_proofing\\_%' AND column_name = 'gallery_id' AND table_name <> 'oc_proofing_galleries'`)) {
		statements.push(`DELETE FROM ${table} WHERE gallery_id NOT IN (SELECT id FROM oc_proofing_galleries);`)
	}
	statements.push("DELETE FROM oc_activity WHERE app = 'proofing_gallery' AND object_type = 'proofing_gallery' AND object_id NOT IN (SELECT id FROM oc_proofing_galleries);")
	statements.push(`DELETE FROM oc_share WHERE share_type = 3 AND uid_owner = ${quote(user)} AND file_source NOT IN (SELECT fileid FROM oc_filecache) AND id NOT IN (SELECT core_share_id FROM oc_proofing_public_links WHERE core_share_id IS NOT NULL);`)
	statements.push(`DELETE FROM oc_proofing_media_cull WHERE owner_uid = ${quote(user)} AND file_id NOT IN (SELECT fileid FROM oc_filecache);`)
	sql(statements.join('\n'))
}

function trashQuery(since, fields) {
	const origin = `(location REGEXP ${quote(`^(\\.proofing-gallery|${testFolderPattern.source.slice(1)})`)} OR (location IN ('.', '') AND id REGEXP ${quote(testFolderPattern.source)}))`
	const age = since === null ? '' : ` AND timestamp >= ${Number(since)}`
	return `SELECT ${fields} FROM oc_files_trash WHERE user = ${quote(user)} AND ${origin}${age}`
}

async function main() {
	const args = process.argv.slice(2)
	const value = name => args[args.indexOf(name) + 1]
	const dryRun = args.includes('--dry-run')
	let galleryIds
	if (args.includes('--ids')) galleryIds = value('--ids').split(',').map(Number)
	else if (args.includes('--since-id')) galleryIds = column(`SELECT id FROM oc_proofing_galleries WHERE id > ${Number(value('--since-id'))}`).map(Number)
	else throw new Error('Pass --since-id <id> or --ids <id,id,...>; add --dry-run to preview.')
	if (!localStackAvailable()) throw new Error('The local Docker stack is not running.')
	console.log(JSON.stringify(await cleanup({ galleryIds, dryRun }), null, 2))
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
	main().catch(error => { console.error(error.message); process.exit(1) })
}
