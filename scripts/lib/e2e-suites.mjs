/**
 * Browser suites run by CI. Each suite gets its own runner and Nextcloud, so keep their run times
 * similar when adding a spec. e2e-suites.test.mjs fails for specs that are missing here.
 */
export const e2eSuites = {
	'e2e-1': [
		'delivery-boundary',
		'ecosystem',
		'feedback-permissions',
		'gallery-phase-filter',
		'regression',
		'review-viewer',
		'native-share-access',
		'owner-exports',
		'security',
		'settings-save',
	],
	'e2e-2': [
		'comment-badges',
		'gallery-counts',
		'guest-uploads',
		'recovery-and-empty-uploads',
		'owner-studio',
		'workflow-continuity',
		'pin-resolution',
		'review-identity',
		'source-rebinding',
		'visibility-boundary',
	],
	'e2e-3': [
		'event',
		'event-link-request',
		'gallery-cover',
		'kiosk',
		'link-inheritance',
		'public-dialog-stack',
		'query-budget',
		'release-highlights',
	],
	'e2e-4': [
		'gallery-duplicate',
		'gallery-roles',
		'gallery-permanent-delete',
		'gallery',
		'preview-versions',
		'public-selection-identity',
		'sorting',
	],
	'e2e-5': [
		'collection',
		'gallery-selection',
		'mutation-recovery',
		'public-hero',
		'share-recovery',
		'studio-comment-lightbox',
	],
}

/** Core flows repeated on the older supported Nextcloud releases. */
export const compatibilitySpecs = ['ecosystem', 'gallery', 'native-share-access']

/** Specs that no suite runs, with the reason. */
export const excludedSpecs = {
	scaling: 'needs large fixtures and runs in the full-scaling job',
}

/** @param {string} suite Suite name from the CI matrix. */
export function specsForSuite(suite) {
	const specs = suite.startsWith('compatibility-') ? compatibilitySpecs : e2eSuites[suite]
	if (!specs) throw new Error(`Unknown E2E suite: ${suite}`)
	return specs.map(spec => `tests/e2e/${spec}.spec.ts`)
}
