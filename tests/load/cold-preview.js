// Run with cold-preview.mjs. Only the temporary public link reaches k6.
import http from 'k6/http'
import { check } from 'k6'
import { Trend } from 'k6/metrics'

const ids = JSON.parse(__ENV.PHOTO_IDS)
const sizes = [900, 2400]
const times = {}
for (const size of sizes) {
	for (const state of ['miss', 'hit']) {
		const key = `preview_${size}_${state}`
		times[key] = new Trend(key, true)
	}
}

export const options = {
	scenarios: { preview: { executor: 'shared-iterations', vus: 1, iterations: ids.length, maxDuration: '5m' } },
	discardResponseBodies: true,
	summaryTrendStats: ['count', 'min', 'med', 'max'],
	thresholds: { checks: ['rate==1'], iterations: [`count==${ids.length}`] },
}

export default function () {
	const size = sizes[__ITER % sizes.length]
	const url = `${__ENV.GALLERY_API}/media/${ids[__ITER]}/preview?x=${size}&y=${size}&mode=fit`
	for (const state of ['miss', 'hit']) {
		const key = `preview_${size}_${state}`
		const response = http.get(url, { redirects: 0, tags: { name: key } })
		const valid = check(response, {
			[key]: r => r.status === 200 && r.headers['Content-Type']?.startsWith('image/')
				&& r.headers['X-Proofing-Derivative-Cache'] === state,
		})
		if (valid) times[key].add(response.timings.duration)
		else console.error(key, response.status, response.headers['Content-Type'], response.headers['X-Proofing-Derivative-Cache'])
	}
}

export function handleSummary(data) {
	const results = Object.fromEntries(Object.keys(times).map(key => [key, data.metrics[key]?.values]))
	return { stdout: JSON.stringify({ milliseconds: results, checks: data.metrics.checks?.values }, null, 2) }
}
