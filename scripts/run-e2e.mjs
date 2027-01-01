#!/usr/bin/env node

import { spawnSync } from 'node:child_process'

import { cleanup, column, localStackAvailable, snapshot } from './e2e-cleanup.mjs'

const baseUrl = new URL(process.env.NEXTCLOUD_URL ?? 'http://127.0.0.1:8080')
const localHosts = new Set(['127.0.0.1', 'localhost', '::1'])
const securityProtections = process.env.E2E_SECURITY_PROTECTIONS === '1'

function run(command, args, options = {}) {
	const result = spawnSync(command, args, {
		cwd: process.cwd(),
		encoding: 'utf8',
		stdio: options.capture ? 'pipe' : 'inherit',
	})
	if (result.status !== 0 && !options.optional) {
		const detail = options.capture ? `\n${result.stderr || result.stdout}` : ''
		throw new Error(`${command} ${args.join(' ')} failed${detail}`)
	}
	return result
}

function prepareLocalNextcloud() {
	if (!localHosts.has(baseUrl.hostname)) return null
	const services = run(
		'docker',
		['compose', 'ps', '--status', 'running', '--services'],
		{ capture: true, optional: true },
	)
	if (services.status !== 0 || !services.stdout.split(/\s+/).includes('nextcloud')) return null

	const occ = (args, options = {}) => run('docker', [
		'compose', 'exec', '-T', '--user', 'www-data', 'nextcloud', 'php', 'occ', ...args,
	], options)
	const containerId = run('docker', ['compose', 'ps', '-q', 'nextcloud'], { capture: true, optional: true }).stdout.trim()
	const gatewayAddresses = containerId === ''
		? []
		: run('docker', [
			'inspect',
			'--format',
			'{{range .NetworkSettings.Networks}}{{.Gateway}} {{end}}',
			containerId,
		], { capture: true, optional: true }).stdout.trim().split(/\s+/).filter(Boolean)
	const keys = ['auth.bruteforce.protection.enabled', 'ratelimit.protection.enabled']
	const original = new Map(keys.map(key => {
		const result = occ(['config:system:get', key], { capture: true, optional: true })
		return [key, result.status === 0 ? { exists: true, value: result.stdout.trim() } : { exists: false, value: '' }]
	}))
	for (const key of keys) occ(['config:system:set', key, '--type=boolean', `--value=${securityProtections ? 'true' : 'false'}`])
	for (const address of new Set(['127.0.0.1', '::1', ...gatewayAddresses])) {
		occ(['security:bruteforce:reset', address])
	}
	// OPcache serves the previous config.php for up to a minute. Requests in that time would still be counted,
	// and Nextcloud honours existing counters for an hour even while the protection is off.
	run('docker', ['compose', 'exec', '-T', 'nextcloud', 'apachectl', 'graceful'], { capture: true, optional: true })
	return () => {
		for (const [key, state] of original) {
			if (state.exists) occ(['config:system:set', key, '--type=boolean', `--value=${state.value}`])
			else occ(['config:system:delete', key], { optional: true })
		}
	}
}

const restoreLocalNextcloud = prepareLocalNextcloud()
// Remove everything the run creates afterwards. Set E2E_KEEP_DATA=1 to keep
// the galleries for debugging a failure.
const keepData = process.env.E2E_KEEP_DATA === '1'
const before = !keepData && localStackAvailable() ? snapshot() : null
const separator = process.argv.indexOf('--')
const playwrightArguments = separator === -1 ? process.argv.slice(2) : process.argv.slice(separator + 1)
let result
try {
	result = run('npm', ['exec', '--', 'playwright', 'test', ...playwrightArguments], { optional: true })
} finally {
	restoreLocalNextcloud?.()
	if (before) {
		try {
			const galleryIds = column(`SELECT id FROM oc_proofing_galleries WHERE id > ${before.galleryId}`).map(Number)
			const removed = await cleanup({ galleryIds, trashSince: before.startedAt })
			console.log(`E2E cleanup removed ${removed.galleries} galleries, ${removed.linkShares} link shares, ${removed.folders} folders and ${removed.trash} trash entries.`)
		} catch (error) {
			console.error(`E2E cleanup failed: ${error.message}`)
		}
	}
}
process.exit(result.status ?? 1)
