import { t } from '../l10n.ts'

import type { PublicGalleryPage } from '../publicTypes.ts'
import { formatDate } from './dateFormat.ts'

type EventDelivery = PublicGalleryPage['gallery']['eventDelivery']

// Links went out by email: date them, and point to the request form when the page offers it.
function releasedEmptyState(delivery: NonNullable<EventDelivery>, studio: string): { title: string; text: string } {
	const date = delivery.sentAt ? formatDate(delivery.sentAt, true) : ''
	const title = date
		? t('proofing_gallery', 'Personal links were emailed on {date}', { date })
		: t('proofing_gallery', 'Your personal link has been sent')
	if (delivery.linkRequest) {
		return {
			title,
			text: studio
				? t('proofing_gallery', 'Search your inbox and spam folder for the email from {studio}. If it has not arrived, you can have it sent again here.', { studio })
				: t('proofing_gallery', 'Look for the email with your personal link, also in your spam folder. If it has not arrived, you can have it sent again here.'),
		}
	}
	return {
		title,
		text: studio
			? t('proofing_gallery', 'Search your inbox and spam folder for the email from {studio}. If it has not arrived, reply to {studio} and they can send it again.', { studio })
			: t('proofing_gallery', 'Look for the email with your personal link. If it has not arrived, check your spam folder or ask your photographer to send it again.'),
	}
}

// An event main link points guests to their personal link and says whether, when and how it was sent.
function eventEmptyState(delivery: EventDelivery | undefined, studioName: string | undefined): { title: string; text: string } {
	const studio = studioName?.trim() ?? ''
	if (delivery?.state === 'scheduled' && delivery.releaseAt) {
		return {
			title: t('proofing_gallery', 'Your photos are on their way'),
			text: studio
				? t('proofing_gallery', '{studio} sends the personal links on {date}. Each guest receives their own link by email.', { studio, date: formatDate(delivery.releaseAt, true) })
				: t('proofing_gallery', 'Personal links will be sent on {date}. Each guest receives their own link by email.', { date: formatDate(delivery.releaseAt, true) }),
		}
	}
	if (delivery?.state === 'sending') {
		return { title: t('proofing_gallery', 'Your photos are on their way'), text: t('proofing_gallery', 'The personal links are being sent by email right now. This can take a few minutes.') }
	}
	if (delivery?.state === 'released' && delivery.emailed === false) {
		return {
			title: t('proofing_gallery', 'Your photos come with a personal link'),
			text: studio
				? t('proofing_gallery', '{studio} shares the personal links directly. Ask them for yours.', { studio })
				: t('proofing_gallery', 'Your photographer shares the personal links directly. Ask them for yours.'),
		}
	}
	if (delivery?.state === 'released') return releasedEmptyState(delivery, studio)
	return {
		title: t('proofing_gallery', 'Your photos come with a personal link'),
		text: t('proofing_gallery', 'Each guest receives their own link. Open yours as soon as it arrives.'),
	}
}

// The empty gallery explains why it is empty: an event main link points guests to their personal
// link, a photo booth promises live arrivals.
export function publicEmptyState(options: { event: boolean; eventDelivery?: EventDelivery; live?: boolean; folder?: boolean; studio?: string; search?: string; uploads?: boolean; sent?: number }): { title: string; text: string } {
	// A search without results says so; it never claims that the photos are gone. Only file names are
	// indexed, so the text says what was searched instead of suggesting another word.
	const query = options.search?.trim() ?? ''
	if (query) {
		if (options.event && !options.folder) return { title: t('proofing_gallery', 'No albums match “{query}”', { query }), text: t('proofing_gallery', 'Try part of the album name, or clear the search to see all albums again.') }
		if (options.folder) return { title: t('proofing_gallery', 'No photos match “{query}”', { query }), text: t('proofing_gallery', 'The search looks at file names in this folder only. Clear the search to see all photos again.') }
		return { title: t('proofing_gallery', 'No photos match “{query}”', { query }), text: t('proofing_gallery', 'The search looks at file names only. Try part of a file name, or clear the search to see all photos again.') }
	}
	if (options.event) return eventEmptyState(options.eventDelivery, options.studio)
	if (options.live) {
		return { title: t('proofing_gallery', 'Waiting for the first photos'), text: t('proofing_gallery', 'New photographs will appear here automatically.') }
	}
	// Folders without visible photos are hidden, so this is reached only through an old or shared folder address.
	if (options.folder) {
		return { title: t('proofing_gallery', 'No photos in this folder'), text: t('proofing_gallery', 'Go back to see all photos in this gallery.') }
	}
	if (options.uploads && options.sent) {
		return { title: t('proofing_gallery', 'Your photos are with the photographer'), text: t('proofing_gallery', 'They appear here once the photographer has approved them.') }
	}
	if (options.uploads) {
		return { title: t('proofing_gallery', 'No photos yet'), text: t('proofing_gallery', 'Be the first to add photos with the button below.') }
	}
	return { title: t('proofing_gallery', 'This gallery is empty'), text: t('proofing_gallery', 'No photos have been added yet.') }
}
