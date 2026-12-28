import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { parse } from 'yaml'
import { compatibilitySpecs, e2eSuites, excludedSpecs, specsForSuite } from './e2e-suites.mjs'

const root = new URL('../../', import.meta.url)
const existing = readdirSync(new URL('tests/e2e/', root))
	.filter(file => file.endsWith('.spec.ts')).map(file => file.replace(/\.spec\.ts$/, '')).sort()

test('every E2E spec runs in exactly one suite or is excluded with a reason', () => {
	const assigned = [...Object.values(e2eSuites).flat(), ...Object.keys(excludedSpecs)].sort()
	assert.deepEqual(assigned, existing)
	for (const reason of Object.values(excludedSpecs)) assert.ok(reason.length > 0)
	for (const spec of compatibilitySpecs) assert.ok(existing.includes(spec))
})

test('CI runs every suite', () => {
	const workflow = parse(readFileSync(new URL('.github/workflows/ci.yml', root), 'utf8'))
	const suites = workflow.jobs.e2e.strategy.matrix.include.map(entry => entry.suite)
	assert.deepEqual(suites.filter(suite => !suite.startsWith('compatibility-')).sort(), Object.keys(e2eSuites).sort())
	const crossBrowser = workflow.jobs.e2e.strategy.matrix.include.filter(entry => entry.cross_browser).map(entry => entry.suite)
	assert.ok(crossBrowser.some(suite => e2eSuites[suite].includes('review-viewer')))
	for (const suite of suites) assert.ok(specsForSuite(suite).length > 0)
	assert.throws(() => specsForSuite('unknown'), /Unknown E2E suite/)
})

test('the CI gate waits for every other job', () => {
	const { jobs } = parse(readFileSync(new URL('.github/workflows/ci.yml', root), 'utf8'))
	assert.deepEqual([...jobs['ci-gate'].needs].sort(), Object.keys(jobs).filter(job => job !== 'ci-gate').sort())
})
