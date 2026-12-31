// Manual benchmark for an isolated local Nextcloud. No accounts or share tokens in the report.
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const base = process.env.NEXTCLOUD_URL
const password = process.env.LOAD_ADMIN_PASSWORD
const count = Number(process.env.LOAD_COUNT ?? 8)
if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(base ?? '') || !password || !process.argv[2]) {
	throw new Error('Set NEXTCLOUD_URL (loopback only), LOAD_ADMIN_PASSWORD and pass a test JPEG path')
}
if (!Number.isInteger(count) || count < 2 || count > 40 || count % 2) throw new Error('LOAD_COUNT must be even, 2–40')
const photo = await readFile(process.argv[2])
if (photo.readUInt16BE() !== 0xffd8) throw new Error('Expected a JPEG')
const folder = 'Cold-preview-' + randomUUID()
const dav = '/remote.php/dav/files/admin/' + folder
const galleries = '/ocs/v2.php/apps/proofing_gallery/api/v1/galleries'
const auth = 'Basic ' + Buffer.from('admin:' + password).toString('base64')
async function send(method, path, body, headers = {}) {
	const response = await fetch(base + path, {
		method, body, redirect: 'error',
		headers: { Connection: 'close', Authorization: auth, 'OCS-APIRequest': 'true', ...headers },
	})
	if (!response.ok) throw new Error(`${method} ${path} returned ${response.status}`)
	return response
}
const post = async (path, data) => (await send('POST', path + '?format=json', JSON.stringify(data), { 'Content-Type': 'application/json' })).json()

let id
await send('MKCOL', dav)
try {
	const properties = '<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop><oc:fileid/></d:prop></d:propfind>'
	const xml = await (await send('PROPFIND', dav, properties, { Depth: '0', 'Content-Type': 'application/xml' })).text()
	const folderId = Number(xml.match(/<(?:oc:)?fileid>(\d+)</)?.[1])
	if (!folderId) throw new Error('Missing fixture folder id')
	// Publishing renders the cover synchronously. Exclude it from both size samples.
	const cover = dav + '/cover.jpg'
	await send('PUT', cover, photo, { 'Content-Type': 'image/jpeg' })
	const coverXml = await (await send('PROPFIND', cover, properties, { Depth: '0', 'Content-Type': 'application/xml' })).text()
	const coverFileId = Number(coverXml.match(/<(?:oc:)?fileid>(\d+)</)?.[1])
	if (!coverFileId) throw new Error('Missing cover id')
	for (let n = 0; n < count; n++) await send('PUT', dav + '/' + n + '.jpg', photo, { 'Content-Type': 'image/jpeg' })
	const gallery = await post(galleries, { folderId, title: folder, settings: { presentation: { coverFileId, watermarkText: 'PROOF' } } })
	id = gallery.id
	const published = await post(galleries + '/' + id + '/publish', { allowDownloads: false })
	const api = base + '/apps/proofing_gallery/public/' + published.gallery.shareToken
	const response = await fetch(api + '/gallery?limit=48')
	if (!response.ok) throw new Error('Public gallery is unavailable')
	const ids = (await response.json()).items.filter(item => !item.folder && item.id !== coverFileId).map(item => item.id)
	if (new Set(ids).size !== count) throw new Error('Unexpected public fixture size')
	const script = await readFile(new URL('cold-preview.js', import.meta.url))
	const output = execFileSync('k6', ['run', '--quiet', '-'], {
		input: script,
		env: { PATH: process.env.PATH, HOME: process.env.HOME, GALLERY_API: api, PHOTO_IDS: JSON.stringify(ids) },
	})
	const report = JSON.parse(output)
	if (!Object.values(report.milliseconds).every(row => row.count === count / 2)) throw new Error('Incomplete preview measurements')
	const out = new URL('out/', import.meta.url)
	await mkdir(out, { recursive: true })
	const result = JSON.stringify({ date: new Date(), bytes: photo.length, copies: count, ...report }, null, 2)
	await writeFile(new URL('cold-preview.json', out), result + '\n')
	console.log(result)
} finally {
	try {
		if (id) await send('DELETE', galleries + '/' + id + '?format=json')
	} finally {
		await send('DELETE', dav)
	}
}
