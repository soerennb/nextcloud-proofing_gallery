import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resolveMailpitUrl } from './mailpit-url.mjs'

test('keeps the default development mailbox for the default stack', () => {
	assert.equal(resolveMailpitUrl({}), 'http://127.0.0.1:8026')
	assert.equal(resolveMailpitUrl({ NEXTCLOUD_URL: 'http://127.0.0.1:8080', COMPOSE_PROJECT_NAME: 'proofing-gallery' }), 'http://127.0.0.1:8026')
})

test('derives the mailbox from a custom MAILPIT_PORT', () => {
	assert.equal(resolveMailpitUrl({ MAILPIT_PORT: '18027', NEXTCLOUD_URL: 'http://127.0.0.1:18081', COMPOSE_PROJECT_NAME: 'pg-pr-maintenance' }), 'http://127.0.0.1:18027')
})

test('refuses the default mailbox for an isolated stack without a Mailpit address', () => {
	// The incident: an isolated project on its own ports cleared the shared mailbox.
	assert.throws(() => resolveMailpitUrl({ NEXTCLOUD_URL: 'http://127.0.0.1:18081' }), /NEXTCLOUD_URL=.*MAILPIT_URL nor MAILPIT_PORT/)
	assert.throws(() => resolveMailpitUrl({ COMPOSE_PROJECT_NAME: 'pg-pr-maintenance' }), /COMPOSE_PROJECT_NAME=pg-pr-maintenance/)
	assert.throws(() => resolveMailpitUrl({ NEXTCLOUD_PORT: '8081' }), /NEXTCLOUD_PORT=8081/)
})

test('rejects a MAILPIT_URL that names another mailbox than MAILPIT_PORT', () => {
	assert.throws(() => resolveMailpitUrl({ MAILPIT_URL: 'http://127.0.0.1:8026', MAILPIT_PORT: '18027' }), /same mailbox/)
	assert.equal(resolveMailpitUrl({ MAILPIT_URL: 'http://127.0.0.1:18027/', MAILPIT_PORT: '18027' }), 'http://127.0.0.1:18027')
	assert.throws(() => resolveMailpitUrl({ MAILPIT_PORT: 'abc' }), /port number/)
})

test('an explicit MAILPIT_URL serves any stack', () => {
	assert.equal(resolveMailpitUrl({ MAILPIT_URL: 'http://mail.internal:8025', NEXTCLOUD_URL: 'https://nc.internal' }), 'http://mail.internal:8025')
})
