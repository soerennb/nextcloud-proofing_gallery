import { computed, ref } from 'vue'
import type { Ref } from 'vue'
import { t } from '../l10n.ts'
import { cancelGalleryPurge } from '../services/galleryPrivacyApi.ts'
import type { ScheduledDeletion } from '../services/galleryPrivacyApi.ts'
import type { GalleryListItem } from '../types.ts'

type Notify = (kind: 'error' | 'success', message: string) => Promise<void>

// Permanent deletion from the archive: the dialog's targets, its outcome on the list, and cancelling a scheduled deletion.
export function useArchiveDeletion(galleries: Ref<GalleryListItem[]>, selectedIds: Ref<number[]>, notify: Notify) {
	const deleting = ref<GalleryListItem[]>([])
	const ownedSelection = computed(() => galleries.value.filter(item => selectedIds.value.includes(item.id) && item.permissions.role === 'owner'))

	function onDeletionClosed(removedIds: number[], scheduled: ScheduledDeletion[] = []) {
		deleting.value = []
		// Deleted now: gone from the archive. Scheduled: stays there, with its date, until the deletion runs.
		const requests = new Map(scheduled.map(item => [item.galleryId, item.request]))
		galleries.value = galleries.value
			.filter(item => !removedIds.includes(item.id))
			.map(item => {
				const request = requests.get(item.id)
				return request && (request.status === 'scheduled' || request.status === 'running')
					? { ...item, deletion: { id: request.id, status: request.status, executeAfter: request.executeAfter } }
					: item
			})
		selectedIds.value = selectedIds.value.filter(id => !removedIds.includes(id) && !requests.has(id))
	}

	async function cancelDeletion(gallery: GalleryListItem) {
		if (!gallery.deletion) return
		try {
			await cancelGalleryPurge(gallery.id, gallery.deletion.id)
			galleries.value = galleries.value.map(item => item.id === gallery.id ? { ...item, deletion: null } : item)
			notify('success', t('proofing_gallery', 'Deletion cancelled. The gallery stays in the archive.')).catch(() => {})
		} catch {
			notify('error', t('proofing_gallery', 'The deletion could not be cancelled. It may already be running.')).catch(() => {})
		}
	}

	return { deleting, ownedSelection, onDeletionClosed, cancelDeletion }
}
