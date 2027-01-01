import { expect, it, vi } from 'vitest'
import { ref } from 'vue'
import type { CollaborationState, MediaItem } from '../publicTypes.ts'
import { usePublicLightboxComments } from './usePublicLightboxComments.ts'

it('isolates drafts and late successes by photo and by thread', async () => {
	const item = ref({ id: 1 } as MediaItem)
	const annotation = ref<CollaborationState['comments'][number] | null>(null)
	let resolve!: (value: boolean) => void
	const request = new Promise<boolean>(done => { resolve = done })
	const mutate = vi.fn().mockReturnValueOnce(request).mockResolvedValue(false)
	const form = usePublicLightboxComments({ item, annotation, mutate, error: () => 'Failed' })
	form.commentBody.value = 'Photo one'
	const saving = form.addComment()
	form.commentBody.value = 'New text'
	item.value.id = 2
	expect(form.commentBody.value).toBe('')
	form.commentBody.value = 'Photo two'
	resolve(true)
	await saving
	expect(form.commentBody.value).toBe('Photo two')
	item.value.id = 1
	expect(form.commentBody.value).toBe('New text')
	expect(mutate).toHaveBeenCalledWith('media/1/comments', 'POST', { body: 'Photo one', annotation: null })
	annotation.value = { id: 9, threadId: 9 } as CollaborationState['comments'][number]
	form.annotationReplyBody.value = 'Retry this'
	await form.addAnnotationReply()
	expect(form.commentError.value).toBe('Failed')
	expect(form.annotationReplyBody.value).toBe('Retry this')
	annotation.value = null
	expect(form.commentError.value).toBeUndefined()
	expect(form.commentBody.value).toBe('New text')
})
