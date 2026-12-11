import axios from '@nextcloud/axios'
import { generateOcsUrl } from '@nextcloud/router'
import { showError } from '@nextcloud/dialogs'
import { t } from '../l10n.ts'
import { computed, onBeforeUnmount, provide, ref } from 'vue'
import type { Ref } from 'vue'
import type { Gallery, MediaItem } from '../types.ts'
import type { CollaborationState } from '../publicTypes.ts'
import type { CommentBadges } from '../domain/commentBadges.ts'
import { useCommentBadges } from './useCommentBadges.ts'
import { subscribeGalleryChanges } from '../services/galleryChangePush.ts'
import { serialTask } from '../domain/serialTask.ts'
import { commentReadHandler } from './useVisibleCommentReads.ts'

export function useOwnerCommentReview(gallery: Ref<Gallery>, items: Ref<MediaItem[]>) {
	const isOwner = computed(() => gallery.value.permissions.role === 'owner')
	const enabled = computed(() => isOwner.value && gallery.value.settings.mode === 'collaboration' && gallery.value.settings.review.comments)
	const activeIndex = ref<number | null>(null)
	const state = ref<CollaborationState | null>(null)
	const images = computed(() => items.value.filter(item => !item.folder && item.mimeType.startsWith('image/')))
	let opening = 0
	let resolving = false
	let activeFileId: number | null = null
	const endpoint = (path: string) => generateOcsUrl(`/apps/proofing_gallery/api/v1/galleries/${gallery.value.id}/${path}`)
	const refreshActiveComments = serialTask(async () => {
		if (!isOwner.value || resolving || activeFileId === null || state.value === null) return
		const fileId = activeFileId, request = opening
		try {
			const response = await axios.get<CollaborationState>(endpoint(`media/${fileId}/comments`))
			if (request === opening && fileId === activeFileId) state.value = response.data
		} catch { /* Keep the last loaded comments during a transient push-refresh failure. */ }
	})
	const { badges, refreshBadges, markCommentsRead } = useCommentBadges({
		items, enabled: () => enabled.value,
		identity: () => String(gallery.value.id),
		reconcile: refreshActiveComments,
		subscribe: refresh => {
			if (!isOwner.value) return { available: false, dispose: () => {} }
			return subscribeGalleryChanges(() => gallery.value.id, change => {
				refresh()
				if (change.kind === 'comments') void refreshActiveComments()
			})
		},
		fetch: async ids => (await axios.get<{ items: CommentBadges }>(endpoint('comment-badges'), { params: { fileIds: ids.join(',') } })).data.items,
		acknowledge: async (fileId, commentIds) => { await axios.post(endpoint(`media/${fileId}/comments/read`), { commentIds: commentIds.join(',') }); return true },
	})
	provide(commentReadHandler, markCommentsRead)
	async function openImage(item: MediaItem) {
		if (!enabled.value) return
		if (activeFileId === item.id && activeIndex.value !== null) return
		const index = images.value.findIndex(image => image.id === item.id)
		if (index < 0) return
		activeIndex.value = index
		activeFileId = item.id
		const request = ++opening
		state.value = null
		if (gallery.value.settings.mode !== 'collaboration' || !gallery.value.settings.review.comments) return
		try {
			const response = await axios.get<CollaborationState>(endpoint(`media/${item.id}/comments`))
			if (request !== opening) return
			state.value = response.data
			const acknowledged = await markCommentsRead(item.id, response.data.comments.filter(comment => comment.deletedAt === null).map(comment => comment.id))
			if (request === opening && !acknowledged) showError(t('proofing_gallery', 'Comments could not be marked as read.'))
		} catch { if (request === opening) showError(t('proofing_gallery', 'Comments could not be loaded.')) }
	}
	function close() { opening++; activeFileId = null; activeIndex.value = null; state.value = null; void refreshBadges() }
	async function setThreadResolved(fileId: number, threadId: number, resolved: boolean): Promise<boolean> {
		if (!enabled.value || resolving || activeFileId !== fileId) return false
		resolving = true
		const request = ++opening
		try {
			await axios.put(endpoint(`media/${fileId}/threads/${threadId}/resolution`), { resolved })
			const response = await axios.get<CollaborationState>(endpoint(`media/${fileId}/comments`))
			if (request === opening && fileId === activeFileId) { state.value = response.data; await refreshBadges() }
			return true
		} catch { return false } finally { resolving = false }
	}
	onBeforeUnmount(() => { opening++ })
	return { isOwner: enabled, badges, images, activeIndex, state, openImage, close, setThreadResolved }
}
