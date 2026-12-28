import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { setTimeout } from 'node:timers/promises'
import { evaluateNpmAudit, isAuditOutage } from './lib/npm-audit.mjs'

const root = resolve(import.meta.dirname, '..')
const attempts = 3

/** npm reports an unreachable advisory service as JSON without an audit; only that is worth a retry. */
async function auditReport() {
	for (let attempt = 1; ; attempt++) {
		const audit = spawnSync('npm', ['audit', '--json', '--audit-level=high'], {
			cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024,
		})
		if (!audit.error && !audit.signal && [0, 1].includes(audit.status)) {
			const report = JSON.parse(audit.stdout)
			if (!isAuditOutage(report)) return report
			if (attempt === attempts) throw new Error(`npm advisory service unavailable: ${report.message ?? 'unknown error'}`)
		} else if (attempt === attempts) {
			throw new Error('npm audit could not complete')
		}
		console.error(`npm audit attempt ${attempt} failed, retrying.`)
		await setTimeout(attempt * 10_000)
	}
}

try {
	const report = await auditReport()
	const result = evaluateNpmAudit(report)
	console.log('Full npm audit:', JSON.stringify(report.metadata.vulnerabilities))
	for (const advisory of result.advisories) console.log(`${advisory.severity}: ${advisory.name} — ${advisory.url}`)
	for (const failure of result.failures) console.error(`Audit blocked: ${failure}`)
	process.exitCode = result.failures.length === 0 ? 0 : 1
} catch (error) {
	console.error(error.message)
	process.exitCode = 1
}
