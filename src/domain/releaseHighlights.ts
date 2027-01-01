import { t } from '../l10n.ts'

export type ReleaseHighlightIcon = 'workspace' | 'design' | 'gallery' | 'feedback' | 'theme'

export interface ReleaseHighlight {
	icon: ReleaseHighlightIcon
	title: string
	text: string
}

export interface ReleaseHighlights {
	/** The major.minor release these highlights introduce. */
	version: string
	highlights: () => ReleaseHighlight[]
}

/**
 * Highlights ship inside the app bundle, so the Studio never fetches anything to show them.
 * Every new major.minor release line needs an entry; patch releases need none. `npm run check:docs`
 * fails for a line without one unless scripts/lib/release-highlights.mjs exempts it with a reason.
 * Newest first.
 */
export const releaseHighlights: ReleaseHighlights[] = [
	{
		version: '1.0',
		highlights: () => [
			{
				icon: 'gallery',
				title: t('proofing_gallery', 'Duplicate a gallery'),
				text: t('proofing_gallery', 'Start a draft with the same source, settings and design. Client feedback stays in the original gallery.'),
			},
			{
				icon: 'workspace',
				title: t('proofing_gallery', 'QR codes for client links'),
				text: t('proofing_gallery', 'Open the QR code from the gallery list or overview and save it as a PNG or SVG.'),
			},
			{
				icon: 'feedback',
				title: t('proofing_gallery', 'Client results'),
				text: t('proofing_gallery', 'Find review rounds, selections and comments together. Each selection shows who sent it.'),
			},
			{
				icon: 'workspace',
				title: t('proofing_gallery', 'Request a personal event link again'),
				text: t('proofing_gallery', 'Invited guests can open the main event link to have their personal link emailed again.'),
			},
			{
				icon: 'gallery',
				title: t('proofing_gallery', 'Track preview progress'),
				text: t('proofing_gallery', 'After publishing, check the overview to see how many previews are ready for guests.'),
			},
		],
	},
	{
		version: '0.17',
		highlights: () => [
			{
				icon: 'feedback',
				title: t('proofing_gallery', 'Decide on what was submitted'),
				text: t('proofing_gallery', 'An approval or change request belongs to exactly the selection your client sent. Drafts and late submissions are shown separately.'),
			},
			{
				icon: 'gallery',
				title: t('proofing_gallery', 'From the note to the spot'),
				text: t('proofing_gallery', 'Click a numbered note in the client comments to open its conversation at the marked spot in the photo.'),
			},
			{
				icon: 'workspace',
				title: t('proofing_gallery', 'Collect photos right away'),
				text: t('proofing_gallery', 'Publish an upload gallery while it is still empty. Guests add the first photos.'),
			},
		],
	},
	{
		version: '0.16',
		highlights: () => [
			{
				icon: 'feedback',
				title: t('proofing_gallery', 'Finish pin conversations'),
				text: t('proofing_gallery', 'Mark a pin conversation as resolved once the retouch is done. Its history stays, and Restore brings the same pin back.'),
			},
			{
				icon: 'gallery',
				title: t('proofing_gallery', 'Comments beside the photo'),
				text: t('proofing_gallery', 'Open an image in Photos to read its comments and marked spots next to it, without switching to the client gallery.'),
			},
			{
				icon: 'workspace',
				title: t('proofing_gallery', 'See where comments are waiting'),
				text: t('proofing_gallery', 'In collaboration galleries, badges show which images and folders have comments. A highlighted badge means there is something you have not read yet.'),
			},
		],
	},
	{
		version: '0.14',
		highlights: () => [
			{
				icon: 'workspace',
				title: t('proofing_gallery', 'A calmer gallery workspace'),
				text: t('proofing_gallery', 'Every gallery has at most six tabs: Overview, Photos, Design, Share, Review and Settings. Culling opens from Photos.'),
			},
			{
				icon: 'design',
				title: t('proofing_gallery', 'Design with a live preview'),
				text: t('proofing_gallery', 'The Design tab shows the real client gallery beside its controls, including a phone frame at true size.'),
			},
			{
				icon: 'gallery',
				title: t('proofing_gallery', 'An editorial client gallery'),
				text: t('proofing_gallery', 'Clients open onto a full-screen cover and get one clear gesture per gallery: choose photos, or like them.'),
			},
			{
				icon: 'feedback',
				title: t('proofing_gallery', 'Client feedback while culling'),
				text: t('proofing_gallery', 'Likes, choices and comments mark the filmstrip, and a Client filter narrows the gallery to what clients reacted to.'),
			},
			{
				icon: 'theme',
				title: t('proofing_gallery', 'Follows your Nextcloud theme'),
				text: t('proofing_gallery', 'The Studio uses your Nextcloud colour, dark mode and high contrast.'),
			},
		],
	},
]

/**
 * Reduces an app version such as 0.14.2 to its release line, 0.14; anything unexpected yields null.
 *
 * @param version The installed app version.
 */
export function releaseLine(version: string | null | undefined): string | null {
	const match = /^(\d+)\.(\d+)(?:\.\d+)?$/.exec(version ?? '')
	return match ? `${Number(match[1])}.${Number(match[2])}` : null
}

export function compareReleaseLines(left: string, right: string): number {
	const [leftMajor, leftMinor] = left.split('.').map(Number)
	const [rightMajor, rightMinor] = right.split('.').map(Number)
	return leftMajor - rightMajor || leftMinor - rightMinor
}

export type ReleaseHighlightDecision =
	| { action: 'none' }
	/** Remember the current release without showing anything, e.g. for someone who has never used the Studio. */
	| { action: 'record'; version: string }
	| { action: 'show'; version: string; release: ReleaseHighlights }

/**
 * Decides once per Studio visit whether to show release highlights.
 * People without a gallery are new, so they start from the current release instead of reading about changes they never saw.
 *
 * @param preference The stored release highlight preference.
 * @param preference.enabled Whether highlights appear after updates.
 * @param preference.seenVersion The last release line whose highlights were shown or skipped.
 * @param appVersion The installed app version.
 * @param hasGalleries Whether this person has galleries, i.e. used the Studio before.
 * @param catalogue The releases with highlights, newest first.
 */
export function decideReleaseHighlights(
	preference: { enabled: boolean; seenVersion: string | null },
	appVersion: string | null | undefined,
	hasGalleries: boolean,
	catalogue: ReleaseHighlights[] = releaseHighlights,
): ReleaseHighlightDecision {
	const current = releaseLine(appVersion)
	if (current === null) return { action: 'none' }
	const seen = preference.seenVersion
	if (seen !== null && compareReleaseLines(seen, current) >= 0) return { action: 'none' }
	if (!preference.enabled || (seen === null && !hasGalleries)) return { action: 'record', version: current }
	const release = catalogue
		.filter(entry => compareReleaseLines(entry.version, current) <= 0 && (seen === null || compareReleaseLines(entry.version, seen) > 0))
		.sort((left, right) => compareReleaseLines(right.version, left.version))[0]
	return release ? { action: 'show', version: current, release } : { action: 'record', version: current }
}
