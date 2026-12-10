#!/usr/bin/env node
// Visits every studio view of the QA matrix (dashboard, archive, help and each
// gallery workspace) at 1440 px and 390 px, light and dark, and records what a
// person would trip over: console errors, failed requests, horizontal
// overflow, controls outside the viewport or covered by other elements, small
// touch targets on mobile and axe WCAG A/AA violations. Screenshots go to
// .local/qa-ui/ for visual review; findings go to .local/qa-ui-report.json.
//
//   node scripts/qa-matrix-ui.mjs [--dark-keys A5,B1,D4,E2] [--only A5,B1]
//
// Read-only: it only navigates and inspects. Only loopback hosts are accepted.

import AxeBuilder from '@axe-core/playwright'
import { chromium } from '@playwright/test'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { inspectLayout, settle } from './lib/qa-layout.mjs'

const projectRoot = path.resolve(import.meta.dirname, '..')
const state = JSON.parse(await readFile(path.join(projectRoot, '.local/qa-matrix.json'), 'utf8'))
const baseURL = new URL(state.baseURL)
if (!['127.0.0.1', 'localhost', '::1'].includes(baseURL.hostname)) throw new Error(`Refusing to inspect non-loopback host: ${baseURL.hostname}`)
const shotDir = path.join(projectRoot, '.local/qa-ui')
await mkdir(shotDir, { recursive: true })

const argument = name => { const index = process.argv.indexOf(name); return index > -1 ? process.argv[index + 1].split(',') : null }
const darkKeys = new Set(argument('--dark-keys') ?? ['A5', 'B1', 'C3', 'D4', 'E2', 'F1', 'G1', 'G2'])
const only = argument('--only')
const workspaces = ['overview', 'photos', 'cull', 'design', 'share', 'review', 'team', 'automation', 'privacy', 'history']
const viewports = { desktop: { width: 1440, height: 900 }, mobile: { width: 390, height: 844 } }

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const findings = []
const views = []

async function session(viewportName, scheme) {
	const context = await browser.newContext({ baseURL: baseURL.origin, viewport: viewports[viewportName], colorScheme: scheme, locale: 'de-DE' })
	const page = await context.newPage()
	await page.goto('/login')
	await page.fill('#user', process.env.QA_ADMIN_USER ?? 'admin')
	await page.fill('#password', process.env.QA_ADMIN_PASSWORD ?? 'admin')
	await Promise.all([page.waitForURL(/apps\//), page.click('button[type=submit]')])
	const problems = { console: [], requests: [] }
	page.on('console', message => { if (message.type() === 'error') problems.console.push(message.text().slice(0, 200)) })
	page.on('pageerror', error => problems.console.push(`pageerror: ${error.message.slice(0, 200)}`))
	page.on('response', response => {
		const url = response.url()
		if (response.status() >= 400 && url.startsWith(baseURL.origin) && !url.includes('/apps/notifications/') && !url.includes('/core/preview')) problems.requests.push(`${response.status()} ${response.request().method()} ${url.replace(baseURL.origin, '').replace(/\?.*/, '')}`)
	})
	await page.goto('/apps/proofing_gallery/')
	await page.waitForLoadState('networkidle')
	return { context, page, problems }
}

async function visit(run, key, route, label, { axe = false } = {}) {
	const { page, problems } = run
	problems.console.length = 0
	problems.requests.length = 0
	await page.evaluate(hash => { window.location.hash = hash }, route)
	await page.waitForTimeout(150)
	await settle(page)
	const actualHash = await page.evaluate(() => window.location.hash)
	const layout = await page.evaluate(inspectLayout, { mobile: run.viewport === 'mobile', root: '#content-vue' })
	const file = `${run.viewport}-${run.scheme}-${key}-${label}.jpg`.replace(/[^\w.-]+/g, '_')
	await page.screenshot({ path: path.join(shotDir, file), type: 'jpeg', quality: 60, fullPage: false })
	let violations = []
	if (axe) {
		const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).include('#content-vue').analyze().catch(error => ({ violations: [{ id: 'axe-error', impact: 'n/a', nodes: [], description: error.message }] }))
		violations = result.violations.map(item => ({ id: item.id, impact: item.impact, count: item.nodes.length, sample: item.nodes.slice(0, 2).map(node => node.target.join(' ')).join(' | ') }))
	}
	const view = { viewport: run.viewport, scheme: run.scheme, key, label, route, actualHash, screenshot: file, layout, console: [...problems.console], requests: [...problems.requests], axe: violations }
	views.push(view)
	const add = (kind, detail) => findings.push({ viewport: run.viewport, scheme: run.scheme, key, label, kind, detail })
	if (layout.horizontalOverflow) add('horizontal-overflow', `scrollWidth ${layout.scrollWidth} > ${layout.width}`)
	for (const item of layout.overflowing) add('outside-viewport', item)
	for (const item of layout.covered) add('covered-control', item)
	for (const item of layout.small) add('small-target', item)
	for (const item of layout.unnamed) add('unnamed-control', item)
	for (const item of problems.console) add('console-error', item)
	for (const item of problems.requests) add('failed-request', item)
	for (const item of violations) add(`axe:${item.id}`, `${item.impact} ×${item.count} ${item.sample}`)
	process.stdout.write('.')
}

const galleries = Object.entries(state.galleries).filter(([key]) => !only || only.includes(key))
const runs = [['desktop', 'light'], ['mobile', 'light'], ['desktop', 'dark'], ['mobile', 'dark']]
for (const [viewport, scheme] of runs) {
	const run = { ...(await session(viewport, scheme)), viewport, scheme }
	const full = scheme === 'light'
	if (!only) for (const [label, route] of [['dashboard', ''], ['attention', 'attention'], ['archive', 'archive'], ['help', 'help']]) await visit(run, 'LIST', route, label, { axe: true })
	for (const [key, entry] of galleries) {
		if (!full && !darkKeys.has(key)) continue
		for (const workspace of workspaces) {
			await visit(run, key, `gallery/${entry.id}/${workspace}`, workspace, { axe: viewport === 'desktop' || scheme === 'dark' })
		}
	}
	await run.context.close()
	process.stdout.write(`\n${viewport}/${scheme} done\n`)
}
await browser.close()

const reportPath = path.join(projectRoot, '.local/qa-ui-report.json')
await writeFile(reportPath, `${JSON.stringify({ generatedAt: new Date().toISOString(), views, findings }, null, 2)}\n`, { mode: 0o600 })
const byKind = new Map()
for (const finding of findings) byKind.set(finding.kind, (byKind.get(finding.kind) ?? 0) + 1)
console.log(`${views.length} views, ${findings.length} findings`)
for (const [kind, count] of [...byKind].sort((a, b) => b[1] - a[1])) console.log(`${String(count).padStart(5)}  ${kind}`)
console.log(`report: ${path.relative(projectRoot, reportPath)}; screenshots: ${path.relative(projectRoot, shotDir)}/`)
