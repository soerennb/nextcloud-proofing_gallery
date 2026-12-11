import { provide, watch } from 'vue'
import type { Ref } from 'vue'
import type { CollaborationState, MediaItem } from '../publicTypes.ts'
import type { CommentBadges } from '../domain/commentBadges.ts'
import { useCommentBadges } from './useCommentBadges.ts'
import { commentReadHandler } from './useVisibleCommentReads.ts'

export function usePublicCommentReview(options: {
	items: Ref<MediaItem[]>
	active: Ref<MediaItem | null>
	state: Ref<CollaborationState | null>
	nonce: Ref<string>
	enabled(): boolean
	load(): Promise<void>
	request(path: string, init?: RequestInit, mayRecover?: boolean): Promise<Response>
}) {
	const { badges, markCommentsRead, refreshBadges } = useCommentBadges({
		items: options.items, enabled: options.enabled, identity: () => options.nonce.value,
		fetch: async ids => {
			const response = await options.request(`collaboration/comment-badges?fileIds=${ids.join(',')}`)
			if (!response.ok) throw response
			return ((await response.json()) as { items: CommentBadges }).items
		},
		acknowledge: async (fileId, commentIds) => {
			if (!options.nonce.value) return false
			const response = await options.request(`collaboration/media/${fileId}/comments/read`, {
				method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ commentIds: commentIds.join(',') }),
			}, false)
			return response.ok
		},
	})
	watch(() => options.state.value?.events?.filter(event => ['comment.created', 'comment.deleted', 'comment.resolved', 'comment.restored'].includes(event.type)).map(event => event.id).join(',') ?? '', events => {
		if (events) void refreshBadges()
	})
	watch(() => [options.active.value?.id, options.nonce.value, options.enabled()] as const, async ([fileId, identity, enabled], _, onCleanup) => {
		if (!fileId || !identity || !enabled) return
		let cancelled = false
		onCleanup(() => { cancelled = true })
		try {
			const response = await options.request(`collaboration?fileIds=${fileId}&cursor=0`)
			if (!response.ok || cancelled) return
			const snapshot = await response.json() as CollaborationState
			if (cancelled || snapshot.reset || !snapshot.comments || identity !== options.nonce.value) return
			// The existing serialized loader remains the only writer of collaboration state.
			await options.load()
			if (cancelled || identity !== options.nonce.value || !options.state.value) return
			const loaded = new Set(options.state.value.comments.filter(comment => comment.fileId === fileId && comment.deletedAt === null).map(comment => comment.id))
			await markCommentsRead(fileId, snapshot.comments.filter(comment => loaded.has(comment.id) && comment.fileId === fileId && comment.deletedAt === null).map(comment => comment.id))
		} catch { /* Opening a photo never forces guest registration or clears failed reads. */ }
	}, { immediate: true })
	provide(commentReadHandler, markCommentsRead)
	return badges
}
