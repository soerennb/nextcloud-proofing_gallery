// Capacity measurement for one public gallery (pg-6f1y.12); run through capacity.sh.
// SCENARIO=guests: GUESTS visitors who open the gallery, scroll the grid and step through the
//   lightbox with think time, as at an event right after the photographer shares the link.
// SCENARIO=steps: an open request rate (RATES, requests per second, 2 minutes each) with the
//   same request mix, to find the rate where p95 crosses one second.
import http from 'k6/http'
import { check, sleep } from 'k6'

const BASE = __ENV.BASE || 'http://127.0.0.1:8090'
const TOKEN = __ENV.TOKEN
const SCENARIO = __ENV.SCENARIO || 'guests'
const GUESTS = Number(__ENV.GUESTS || 300)
const RATES = (__ENV.RATES || '25,50,75,100').split(',').map(Number)
if (!TOKEN) throw new Error('TOKEN is required')

const api = `${BASE}/index.php/apps/proofing_gallery/public/${TOKEN}`
const pick = values => values[Math.floor(Math.random() * values.length)]
const preview = (id, size) => `${api}/media/${id}/preview?x=${size}&y=${size}&mode=fit`

const scenarios = {
	guests: {
		executor: 'ramping-vus',
		startVUs: 0,
		stages: [{ duration: '60s', target: GUESTS }, { duration: '5m', target: GUESTS }, { duration: '15s', target: 0 }],
		gracefulRampDown: '15s',
	},
	steps: {
		executor: 'ramping-arrival-rate',
		startRate: RATES[0],
		timeUnit: '1s',
		preAllocatedVUs: 100,
		maxVUs: 600,
		stages: RATES.flatMap(rate => [{ duration: '15s', target: rate }, { duration: __ENV.STEP || '2m', target: rate }]),
	},
}

export const options = {
	scenarios: { main: scenarios[SCENARIO] },
	summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
	thresholds: Object.fromEntries(['html', 'page', 'thumb', 'lightbox'].map(endpoint => [`http_req_duration{endpoint:${endpoint}}`, ['p(95)<1000']])),
}

export function setup() {
	const jar = http.cookieJar()
	http.get(`${BASE}/index.php/s/${TOKEN}`)
	const ids = []
	for (let offset = 0; offset < 10000; offset += 48) {
		const response = http.get(`${api}/gallery?limit=48&offset=${offset}`)
		const items = response.json('items') || []
		items.forEach(item => ids.push(item.id))
		if (items.length < 48) break
	}
	jar.clear(BASE)
	if (ids.length === 0) throw new Error('gallery is empty or not reachable')
	return { ids }
}

function openGallery() {
	check(http.get(`${BASE}/index.php/s/${TOKEN}`, { tags: { endpoint: 'html' } }), { 'html 200': r => r.status === 200 })
}

function request(ids) {
	const roll = Math.random()
	if (roll < 0.6) return check(http.get(preview(pick(ids), 900), { tags: { endpoint: 'thumb' } }), { 'thumb 200': r => r.status === 200 })
	if (roll < 0.8) return check(http.get(preview(pick(ids), 2400), { tags: { endpoint: 'lightbox' } }), { 'lightbox 200': r => r.status === 200 })
	if (roll < 0.95) return check(http.get(`${api}/gallery?limit=48&offset=${48 * Math.floor(Math.random() * Math.ceil(ids.length / 48))}`, { tags: { endpoint: 'page' } }), { 'page 200': r => r.status === 200 })
	return openGallery()
}

export default function ({ ids }) {
	if (SCENARIO === 'steps') {
		if (__ITER === 0) openGallery()
		request(ids)
		return
	}
	if (__ITER === 0) {
		openGallery()
		http.batch(ids.slice(0, 12).map(id => ['GET', preview(id, 900), null, { tags: { endpoint: 'thumb' } }]))
	}
	if (Math.random() < 0.3) {
		// Scroll: the next grid page and the thumbnails that come into view.
		const offset = 48 * Math.floor(Math.random() * Math.ceil(ids.length / 48))
		check(http.get(`${api}/gallery?limit=48&offset=${offset}`, { tags: { endpoint: 'page' } }), { 'page 200': r => r.status === 200 })
		http.batch(ids.slice(offset, offset + 8).map(id => ['GET', preview(id, 900), null, { tags: { endpoint: 'thumb' } }]))
			.forEach(r => check(r, { 'thumb 200': x => x.status === 200 }))
		sleep(8 + Math.random() * 8)
	} else {
		// Lightbox: one step forward; PhotoSwipe preloads the next large image.
		check(http.get(preview(pick(ids), 2400), { tags: { endpoint: 'lightbox' } }), { 'lightbox 200': r => r.status === 200 })
		sleep(4 + Math.random() * 6)
	}
}
