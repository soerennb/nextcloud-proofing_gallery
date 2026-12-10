import { n } from '@nextcloud/l10n'

import type { MediaItem } from '../publicTypes.ts'

// "12 photos" while every known item is an image; "10 photos · 2 videos" once the whole gallery is
// loaded and contains videos, and the neutral "12 items" when videos exist but not all items are known.
export function publicMediaCountLabel(total: number, loaded: Pick<MediaItem, 'mimeType' | 'folder'>[]): string {
	const media = loaded.filter(item => !item.folder)
	const videos = media.filter(item => item.mimeType.startsWith('video/')).length
	if (videos === 0) return n('proofing_gallery', '%n photo', '%n photos', total)
	if (media.length < total) return n('proofing_gallery', '%n item', '%n items', total)
	const photos = total - videos
	if (photos === 0) return n('proofing_gallery', '%n video', '%n videos', videos)
	return `${n('proofing_gallery', '%n photo', '%n photos', photos)} · ${n('proofing_gallery', '%n video', '%n videos', videos)}`
}
