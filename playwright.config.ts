import { defineConfig } from '@playwright/test'
import { resolveMailpitUrl } from './scripts/lib/mailpit-url.mjs'

// Fail before any test runs when an isolated stack would reach the shared mailbox.
process.env.MAILPIT_URL = resolveMailpitUrl(process.env)

export default defineConfig({
	testDir: './tests/e2e',
	globalSetup: './tests/e2e/global-setup.ts',
	outputDir: './test-results',
	fullyParallel: false,
	// The suite deliberately shares one Nextcloud tenant and its seeded gallery.
	// Serial execution prevents revision conflicts between spec files.
	workers: 1,
	retries: 0,
	// Protected-route checks run separately with Nextcloud throttling enabled.
	grep: process.env.E2E_SECURITY_PROTECTIONS === '1' ? /@protected/ : undefined,
	grepInvert: process.env.E2E_SECURITY_PROTECTIONS === '1' ? undefined : /@protected/,
	reporter: process.env.CI
		? [['github'], ['html', { open: 'never', outputFolder: 'playwright-report' }]]
		: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
	use: {
		baseURL: process.env.NEXTCLOUD_URL ?? 'http://127.0.0.1:8080',
		browserName: 'chromium',
		headless: true,
		launchOptions: process.env.CHROMIUM_PATH
			? { executablePath: process.env.CHROMIUM_PATH }
			: {},
		trace: 'retain-on-failure',
		screenshot: 'only-on-failure',
		video: 'retain-on-failure',
	},
})
