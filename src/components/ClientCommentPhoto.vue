<script setup lang="ts">
import { computed, onMounted, ref, toRef } from 'vue'
import { t } from '../l10n.ts'
import type { Gallery, MediaItem } from '../types.ts'
import type { OwnerComment } from '../services/galleryApi.ts'
import { useOwnerCommentReview } from '../composables/useOwnerCommentReview.ts'
import OwnerCommentLightbox from './OwnerCommentLightbox.vue'

const props = defineProps<{ gallery: Gallery; comment: OwnerComment }>()
const emit = defineEmits<{ close: []; resolved: [threadId: number, resolvedAt: number | null] }>()
// Only pinned images reach this viewer. The preview endpoint supplies the image itself.
const images = computed<MediaItem[]>(() => [{
	id: props.comment.fileId,
	name: props.comment.fileName ?? t('proofing_gallery', 'Photo'),
	folder: false,
	mimeType: 'image/*',
	size: 0,
	modifiedAt: 0,
	etag: '',
}])
const review = useOwnerCommentReview(toRef(props, 'gallery'), images)
const { state, loading, error, hasMore } = review
const target = ref<number>()
async function open() {
	review.close()
	await review.openImage(images.value[0])
	// Pin ordinals are chronological, while the API pages newest first.
	while (hasMore.value && !error.value && review.enabled.value) await review.loadMore()
	target.value = state.value?.comments.find(item => (item.threadId ?? item.id) === props.comment.threadId && item.annotations.length)?.id
}
async function resolve(fileId: number, threadId: number, resolved: boolean) {
	const ok = await review.setThreadResolved(fileId, threadId, resolved)
	if (ok) emit('resolved', threadId, state.value?.comments.find(item => (item.threadId ?? item.id) === threadId)?.resolvedAt ?? null)
	return ok
}
onMounted(open)
</script>

<template>
	<OwnerCommentLightbox v-if="target && !error && !loading"
		:gallery="gallery"
		:items="images"
		:initial-index="0"
		:initial-comment-id="target"
		:state="state"
		:loading="loading"
		:error="error"
		:has-more="hasMore"
		:set-thread-resolved="resolve"
		@close="emit('close')" />
	<p v-else-if="loading" role="status">
		{{ t('proofing_gallery', 'Loading comments') }}
	</p>
	<p v-else role="alert">
		{{ t('proofing_gallery', 'Comments could not be loaded.') }}
		<button type="button" @click="open">
			{{ t('proofing_gallery', 'Try again') }}
		</button>
		<button type="button" @click="emit('close')">
			{{ t('proofing_gallery', 'Close') }}
		</button>
	</p>
</template>
