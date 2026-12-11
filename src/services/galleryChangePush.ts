import { listen } from '@nextcloud/notify_push'

export const GALLERY_CHANGED_EVENT = 'proofing_gallery:changed'
type GalleryChange = { galleryId: number; kind: 'comments' | 'read' }
type Subscriber = (change: GalleryChange) => void
const subscribers = new Set<Subscriber>()
let registered = false
let available = false

function dispatch(event: string, body: unknown) {
	if (event !== GALLERY_CHANGED_EVENT || body === null || typeof body !== 'object') return
	const change = body as Partial<GalleryChange>
	if (!Number.isSafeInteger(change.galleryId) || (change.kind !== 'comments' && change.kind !== 'read')) return
	for (const subscriber of subscribers) {
		try { subscriber(change as GalleryChange) } catch { /* One gallery cannot interrupt other subscribers. */ }
	}
}

/**
 * Reuse Nextcloud's shared connection; dispose only our own callback.
 *
 * @param galleryId Current gallery, evaluated when an event arrives.
 * @param changed Refresh this subscriber's authorized state.
 */
export function subscribeGalleryChanges(galleryId: () => number, changed: (change: GalleryChange) => void) {
	const subscriber: Subscriber = change => { if (change.galleryId === galleryId()) changed(change) }
	subscribers.add(subscriber)
	if (!registered) {
		try { available = listen(GALLERY_CHANGED_EVENT, dispatch); registered = true } catch { available = false }
	}
	return { available, dispose: () => { subscribers.delete(subscriber) } }
}
