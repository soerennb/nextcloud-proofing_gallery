// Resolves the Mailpit API the E2E suite may read and clear. Tests delete every
// message in that mailbox, so a stack on its own ports must never fall back to
// the default development mailbox.

const defaultUrl = 'http://127.0.0.1:8026'
const defaultNextcloudPort = '8080'
const defaultProject = 'proofing-gallery'

/**
 * @param {Record<string, string | undefined>} env Process environment of the E2E run.
 * @return {string} Mailpit base URL without a trailing slash.
 */
export function resolveMailpitUrl(env) {
	const explicit = env.MAILPIT_URL?.trim()
	const port = env.MAILPIT_PORT?.trim()
	if (port !== undefined && port !== '' && !/^\d+$/.test(port)) {
		throw new Error(`MAILPIT_PORT must be a port number, got "${port}".`)
	}
	if (explicit) {
		const url = new URL(explicit)
		const urlPort = url.port || (url.protocol === 'https:' ? '443' : '80')
		if (port && urlPort !== port) {
			throw new Error(`MAILPIT_URL (${explicit}) does not use MAILPIT_PORT ${port}; they must name the same mailbox.`)
		}
		return explicit.replace(/\/+$/, '')
	}
	if (port) {
		return `http://127.0.0.1:${port}`
	}
	const reasons = []
	if (env.COMPOSE_PROJECT_NAME && env.COMPOSE_PROJECT_NAME !== defaultProject) {
		reasons.push(`COMPOSE_PROJECT_NAME=${env.COMPOSE_PROJECT_NAME}`)
	}
	if (env.NEXTCLOUD_PORT && env.NEXTCLOUD_PORT !== defaultNextcloudPort) {
		reasons.push(`NEXTCLOUD_PORT=${env.NEXTCLOUD_PORT}`)
	}
	if (env.NEXTCLOUD_URL) {
		const nextcloud = new URL(env.NEXTCLOUD_URL)
		const nextcloudPort = nextcloud.port || (nextcloud.protocol === 'https:' ? '443' : '80')
		if (nextcloudPort !== defaultNextcloudPort) {
			reasons.push(`NEXTCLOUD_URL=${env.NEXTCLOUD_URL}`)
		}
	}
	if (reasons.length > 0) {
		throw new Error(`E2E targets a non-default stack (${reasons.join(', ')}) but neither MAILPIT_URL nor MAILPIT_PORT is set. Set one of them so the suite does not clear the default development mailbox at ${defaultUrl}.`)
	}
	return defaultUrl
}
