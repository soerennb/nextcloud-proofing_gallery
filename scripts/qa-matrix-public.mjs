#!/usr/bin/env node
// Opens every public link of the QA matrix as an anonymous guest at 1440 px
// and 390 px (light and dark) and checks the guest experience: the page and
// its state screens render, every photo is reachable by scrolling, rows
// continue below the hero, the lightbox opens with its controls and filmstrip
// inside the viewport, keyboard navigation and Escape work, plus the layout
// and axe checks shared with the studio sweep. Screenshots go to
// .local/qa-public/, findings to .local/qa-public-report.json.
//
//   node scripts/qa-matrix-public.mjs [--only A4,B1]
//
// It never submits feedback. Only loopback hosts are accepted.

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
const shotDir = path.join(projectRoot, '.local/qa-public')
await mkdir(shotDir, { recursive: true })
const onlyIndex = process.argv.indexOf('--only')
const only = onlyIndex > -1 ? process.argv[onlyIndex + 1].split(',') : null
const tokenOf = url => new URL(url).pathname.split('/').filter(Boolean).at(-1)

// ---------------------------------------------------------------- targets

const targets = []
for (const [key, entry] of Object.entries(state.galleries)) {
	if (only && !only.includes(key)) continue
	// An event's main link and an empty gallery show a hint instead of a grid.
	if (entry.shareToken && entry.status === 'published' && !entry.expected?.publicDenied) targets.push({ key, label: 'primary', token: entry.shareToken, expect: key.startsWith('D') || entry.expected?.mediaCount === 0 ? 'other' : 'gallery' })
	if (entry.formerToken) targets.push({ key, label: 'former-link', token: entry.formerToken, expect: 'closed' })
	if (entry.status === 'archived' && entry.shareToken) targets.push({ key, label: 'archived-link', token: entry.shareToken, expect: 'closed' })
	if (entry.expected?.publicDenied && entry.shareToken) targets.push({ key, label: 'deleted-source', token: entry.shareToken, expect: 'closed' })
	for (const [label, link] of Object.entries(entry.links ?? {})) {
		const expect = { password: 'password', expired: 'closed' }[label] ?? 'gallery'
		targets.push({ key, label, token: link.token, expect })
	}
	for (const recipient of entry.recipients ?? []) {
		if (recipient.url) targets.push({ key, label: recipient.revoked ? `recipient-revoked` : 'recipient-pin', token: tokenOf(recipient.url), expect: recipient.revoked ? 'closed' : 'password' })
	}
}

const runs = [
	{ viewport: 'desktop', size: { width: 1440, height: 900 }, scheme: 'light' },
	{ viewport: 'mobile', size: { width: 390, height: 844 }, scheme: 'light' },
	{ viewport: 'desktop', size: { width: 1440, height: 900 }, scheme: 'dark' },
	{ viewport: 'mobile', size: { width: 390, height: 844 }, scheme: 'dark' },
]
const darkKeys = new Set(['A4', 'A5', 'B2', 'C3', 'D4', 'E2', 'G1', 'G2'])

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const findings = []
const views = []

// Which photo the lightbox shows. Evaluated in the page so that a missing
// element answers null at once instead of waiting for a locator timeout.
const currentSlide = () => document.querySelector('.pswp__counter')?.textContent?.trim()
	|| [...document.querySelectorAll('.pswp__item')].find(item => item.getAttribute('aria-hidden') !== 'true')?.querySelector('img.pswp__img, video')?.getAttribute('alt')
	|| null

for (const run of runs) {
	for (const target of targets) {
		if (run.scheme === 'dark' && !darkKeys.has(target.key)) continue
		if (run.scheme === 'dark' && target.label !== 'primary') continue
		const context = await browser.newContext({ baseURL: baseURL.origin, viewport: run.size, colorScheme: run.scheme, locale: 'de-DE', isMobile: run.viewport === 'mobile', hasTouch: run.viewport === 'mobile' })
		const page = await context.newPage()
		const problems = { console: [], requests: [] }
		page.on('console', message => { if (message.type() === 'error') problems.console.push(message.text().slice(0, 200)) })
		page.on('pageerror', error => problems.console.push(`pageerror: ${error.message.slice(0, 200)}`))
		page.on('response', response => {
			const url = response.url()
			if (response.status() >= 500 || (response.status() >= 400 && target.expect === 'gallery' && url.includes('/apps/proofing_gallery/'))) problems.requests.push(`${response.status()} ${response.request().method()} ${url.replace(baseURL.origin, '').replace(/\?.*/, '')}`)
		})
		const tag = `${run.viewport}-${run.scheme}-${target.key}-${target.label}`
		const add = (kind, detail) => findings.push({ viewport: run.viewport, scheme: run.scheme, key: target.key, label: target.label, kind, detail })
		const view = { ...target, viewport: run.viewport, scheme: run.scheme }
		try {
			const response = await page.goto(`/s/${target.token}`)
			view.status = response?.status()
			await settle(page, 600)
			await page.screenshot({ path: path.join(shotDir, `${tag}-top.jpg`), type: 'jpeg', quality: 60 })
			const hasGrid = await page.locator('.media-grid').count() > 0
			const hasPassword = await page.locator('input[type=password]').count() > 0
			// A story layout replaces the grid with authored sections; it is still the gallery screen.
			const hasStory = await page.locator('[class*="story-gallery__section--"]').count() > 0
			view.screen = hasGrid || hasStory ? 'gallery' : hasPassword ? 'password' : 'other'
			view.heading = (await page.locator('h1, h2').first().textContent().catch(() => ''))?.trim().slice(0, 80)
			if (target.expect !== view.screen && !(target.expect === 'closed' && view.screen === 'other')) add('unexpected-screen', `expected ${target.expect}, got ${view.screen} (HTTP ${view.status}, "${view.heading}")`)
			if (target.expect === 'closed' && view.status === 200 && view.screen === 'other') add('closed-link-status', `closed link answers HTTP 200 ("${view.heading}")`)

			// Staged variants: the seeded title image and story sections must actually render.
			const staged = state.galleries[target.key]?.expected ?? {}
			if (target.label === 'primary' && staged.heroFileId && await page.locator('.gallery-hero__image').count() === 0) add('missing-hero', 'custom title image not rendered')
			if (target.label === 'primary' && staged.storySections) {
				const rendered = await page.locator('[class*="story-gallery__section--"]').count()
				if (rendered < staged.storySections) add('missing-story', `${rendered} of ${staged.storySections} story sections rendered`)
			}
			const layout = await page.evaluate(inspectLayout, { mobile: run.viewport === 'mobile' })
			view.layout = layout
			if (layout.horizontalOverflow) add('horizontal-overflow', `scrollWidth ${layout.scrollWidth} > ${layout.width}`)
			for (const item of layout.overflowing) add('outside-viewport', item)
			for (const item of layout.covered) add('covered-control', item)
			for (const item of layout.small) add('small-target', item)
			for (const item of layout.unnamed) add('unnamed-control', item)
			const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze().catch(error => ({ violations: [{ id: 'axe-error', impact: 'n/a', nodes: [], description: error.message }] }))
			for (const item of axe.violations) add(`axe:${item.id}`, `${item.impact} ×${item.nodes.length} ${item.nodes.slice(0, 2).map(node => node.target.join(' ')).join(' | ')}`)

			if (hasGrid) {
				const api = await (await fetch(new URL(`/index.php/apps/proofing_gallery/public/${target.token}/gallery`, baseURL))).json().catch(() => ({}))
				const expectedMedia = api.mediaTotal ?? null
				let previous = -1
				for (let round = 0; round < 40; round++) {
					const count = await page.locator('.media-tile:not(.media-tile--folder)').count()
					if (count === previous) break
					previous = count
					await page.mouse.wheel(0, 4000)
					await page.waitForTimeout(400)
					await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {})
				}
				view.tiles = previous
				view.expectedMedia = expectedMedia
				if (expectedMedia !== null && previous < expectedMedia) add('media-unreachable', `${previous} of ${expectedMedia} photos reachable by scrolling`)
				const width = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
				if (width > 1) add('horizontal-overflow-scrolled', `${width}px after scrolling`)
				await page.screenshot({ path: path.join(shotDir, `${tag}-bottom.jpg`), type: 'jpeg', quality: 60 })
				const below = await page.evaluate(() => {
					const lead = document.querySelector('.media-tile--lead')
					if (!lead) return null
					const hero = lead.getBoundingClientRect()
					const rest = [...document.querySelectorAll('.media-tile')].filter(tile => tile !== lead).map(tile => tile.getBoundingClientRect())
					const beside = rest.filter(rect => rect.top < hero.bottom - 2 && rect.bottom > hero.top + 2).length
					const under = rest.filter(rect => rect.top >= hero.bottom - 2).length
					// A few photos may all fit beside the hero; only tiles that are neither beside nor below it are lost.
					return { lost: rest.length - beside - under, under, rest: rest.length }
				})
				if (below && below.lost > 0) add('rows-stop-at-hero', `${below.lost} of ${below.rest} tiles are neither beside nor below the hero tile`)

				await page.evaluate(() => window.scrollTo(0, 0))
				const first = page.locator('.media-tile:not(.media-tile--folder) .media-tile__open').first()
				if (await first.count()) {
					await first.click()
					const opened = await page.locator('.pswp').first().waitFor({ state: 'visible', timeout: 6000 }).then(() => true).catch(() => false)
					if (!opened) add('lightbox-not-opened', 'clicking the first photo did not open the lightbox')
					else {
						await settle(page, 500)
						await page.screenshot({ path: path.join(shotDir, `${tag}-lightbox.jpg`), type: 'jpeg', quality: 60 })
						const lightbox = await page.evaluate(inspectLayout, { mobile: run.viewport === 'mobile', root: '.pswp' })
						for (const item of lightbox.overflowing) add('lightbox-outside-viewport', item)
						for (const item of lightbox.covered) add('lightbox-covered-control', item)
						for (const item of lightbox.small) add('lightbox-small-target', item)
						for (const item of lightbox.unnamed) add('lightbox-unnamed-control', item)
						const strip = await page.evaluate(() => {
							const element = document.querySelector('.public-filmstrip')
							if (!element) return null
							const rect = element.getBoundingClientRect()
							return { inside: rect.left >= -1 && rect.top >= -1 && rect.right <= window.innerWidth + 1 && rect.bottom <= window.innerHeight + 1, rect: [Math.round(rect.left), Math.round(rect.top), Math.round(rect.right), Math.round(rect.bottom)] }
						})
						view.filmstrip = strip
						if (strip && !strip.inside) add('filmstrip-outside-viewport', JSON.stringify(strip.rect))
						const before = await page.evaluate(currentSlide)
						await page.keyboard.press('ArrowRight')
						await page.waitForTimeout(500)
						const after = await page.evaluate(currentSlide)
						if ((view.tiles ?? 0) > 1 && before !== null && before === after) add('lightbox-arrow-key', `ArrowRight did not move (${before})`)
						await page.keyboard.press('Escape')
						const closed = await page.locator('.pswp').first().waitFor({ state: 'hidden', timeout: 4000 }).then(() => true).catch(() => false)
						if (!closed) add('lightbox-escape', 'Escape did not close the lightbox')
						const focus = await page.evaluate(() => document.activeElement?.className ?? document.activeElement?.tagName)
						view.focusAfterClose = focus
						if (closed && !String(focus).includes('media-tile')) add('focus-not-restored', `focus after closing: ${focus}`)
					}
				}
			}
		} catch (error) {
			add('script-error', error.message.slice(0, 200))
		}
		// A closed link answers 404 on purpose; the browser logs that response as a console error.
		for (const item of problems.console) if (!(target.expect === 'closed' && view.status === 404 && /status of 404/.test(item))) add('console-error', item)
		for (const item of problems.requests) add('failed-request', item)
		views.push(view)
		await context.close()
		process.stdout.write('.')
	}
	process.stdout.write(`\n${run.viewport}/${run.scheme} done\n`)
}
await browser.close()

const reportPath = path.join(projectRoot, '.local/qa-public-report.json')
await writeFile(reportPath, `${JSON.stringify({ generatedAt: new Date().toISOString(), views, findings }, null, 2)}\n`, { mode: 0o600 })
const byKind = new Map()
for (const finding of findings) byKind.set(finding.kind, (byKind.get(finding.kind) ?? 0) + 1)
console.log(`${views.length} views, ${findings.length} findings`)
for (const [kind, count] of [...byKind].sort((a, b) => b[1] - a[1])) console.log(`${String(count).padStart(5)}  ${kind}`)
console.log(`report: ${path.relative(projectRoot, reportPath)}; screenshots: ${path.relative(projectRoot, shotDir)}/`)
