import { computed, ref } from 'vue'

import { n, t } from '../l10n.ts'
import type { MediaCull } from '../types.ts'

type CullChange = Partial<Pick<MediaCull, 'rating' | 'color' | 'pick'>>

// The last twenty culling steps, each with the words the undo button uses to name it.
export function useCullUndo(nameOf: (fileId: number) => string | undefined) {
	const stack = ref<Array<{ before: Record<number, MediaCull>, label: string }>>([])

	function describe(ids: number[], changes: CullChange): string {
		const target = (ids.length === 1 ? nameOf(ids[0]) : undefined) ?? n('proofing_gallery', '%n photo', '%n photos', ids.length)
		if ('rating' in changes) return t('proofing_gallery', 'Undo rating on {target}', { target })
		if ('color' in changes) return t('proofing_gallery', 'Undo colour label on {target}', { target })
		return t('proofing_gallery', 'Undo pick or reject on {target}', { target })
	}

	return {
		stack,
		remember: (before: Record<number, MediaCull>, ids: number[], changes: CullChange) => {
			stack.value = [...stack.value.slice(-19), { before, label: describe(ids, changes) }]
		},
		take: () => {
			const last = stack.value.at(-1)
			if (last) stack.value = stack.value.slice(0, -1)
			return last?.before
		},
		label: computed(() => stack.value.at(-1)?.label),
		title: computed(() => {
			const last = stack.value.at(-1)
			return last ? `${last.label} (${t('proofing_gallery', 'Ctrl/⌘ Z')})` : t('proofing_gallery', 'Nothing to undo')
		}),
	}
}
