import { computed, reactive, ref } from 'vue'
import type { Ref } from 'vue'
import type { CollaborationState, MediaItem } from '../publicTypes.ts'

type Comment = CollaborationState['comments'][number]
// Unsent text outlives the viewer: closing a photo after a failed send must not cost the comment.
const drafts = reactive(new Map<string, { body: string }>())
export function usePublicLightboxComments(options: {
	item: Ref<MediaItem | null>
	annotation: Ref<Comment | null>
	mutate(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown): Promise<boolean>
	error: () => string | undefined
}) {
	const errors = reactive(new Map<string, string>())
	const pending = new Set<string>()
	const photo = computed(() => String(options.item.value?.id))
	const thread = computed(() => options.annotation.value?.threadId ?? options.annotation.value?.id)
	const context = computed(() => thread.value ? `${photo.value}/${thread.value}` : photo.value)
	const commentError = computed(() => errors.get(context.value))
	function draft(key: Ref<string>) {
		return computed({
			get: () => drafts.get(key.value)?.body ?? '',
			set: (body: string) => { if (body) drafts.set(key.value, { body }); else drafts.delete(key.value) },
		})
	}
	const commentBody = draft(photo)
	const annotationReplyBody = draft(context)
	const editingCommentId = ref<number | null>(null)
	const editingCommentBody = ref('')

	async function save(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) {
		const key = context.value
		if (pending.has(key)) return false
		pending.add(key)
		errors.delete(key)
		try {
			const ok = await options.mutate(path, method, body)
			const error = options.error()
			if (!ok && error) errors.set(key, error)
			return ok
		} finally {
			pending.delete(key)
		}
	}
	async function send(parentId?: number) {
		const item = options.item.value
		const key = context.value
		const submitted = drafts.get(key)
		if (!item || !submitted?.body.trim()) return
		const { body } = submitted
		const payload = parentId ? { body, parentId } : { body, annotation: null }
		if (await save(`media/${item.id}/comments`, 'POST', payload) && drafts.get(key) === submitted) drafts.delete(key)
	}
	function addComment() { return send() }
	function addAnnotationReply() { if (thread.value) return send(thread.value) }
	function deleteComment(id: number) { return save(`comments/${id}`, 'DELETE') }
	function editComment(comment: Comment) { editingCommentId.value = comment.id; editingCommentBody.value = comment.body }
	async function saveEditedComment(commentId: number) {
		const body = editingCommentBody.value
		if (body.trim() && await save(`comments/${commentId}`, 'PUT', { body }) && editingCommentId.value === commentId && editingCommentBody.value === body) {
			editingCommentId.value = null
			editingCommentBody.value = ''
		}
	}
	return { commentBody, annotationReplyBody, editingCommentId, editingCommentBody, addComment, addAnnotationReply, editComment, saveEditedComment, deleteComment, commentError }
}
