import { inject, watch } from 'vue'
import type { InjectionKey, Ref } from 'vue'

export const commentReadHandler: InjectionKey<(fileId: number, commentIds: number[]) => Promise<boolean>> = Symbol('commentReadHandler')

/**
 * A displayed conversation acknowledges only messages visible for a second.
 *
 * @param root Presented feedback panel.
 * @param active Whether the conversation is currently open.
 */
export function useVisibleCommentReads(root: Ref<HTMLElement | null>, active: () => boolean) {
	const acknowledge = inject(commentReadHandler, undefined)
	watch(() => [root.value, active()] as const, ([element, enabled], _, onCleanup) => {
		if (!element || !enabled || !acknowledge || typeof IntersectionObserver === 'undefined') return
		const visible = new Map<Element, number>(), observed = new Set<Element>(), intersecting = new Set<Element>(), attempted = new Set<string>()
		let timer: ReturnType<typeof setTimeout> | undefined
		let disposed = false
		function schedule() {
			if (!timer && visible.size) timer = setTimeout(flush, Math.max(0, Math.min(...visible.values()) + 1000 - Date.now()))
		}
		function retry(fileId: number, ids: number[]) {
			for (const id of ids) attempted.delete(`${fileId}:${id}`)
			if (disposed || document.hidden || !active()) return
			for (const row of intersecting) {
				const data = (row as HTMLElement).dataset
				if (Number(data.commentFileId) === fileId && ids.includes(Number(data.commentReadId))) visible.set(row, Date.now() + 9000)
			}
			schedule()
		}
		function flush() {
			timer = undefined
			if (disposed || document.hidden || !active()) return
			const batches = new Map<number, number[]>()
			for (const [row, since] of visible) {
				if (Date.now() - since < 1000) continue
				visible.delete(row)
				if (!row.isConnected || !element!.contains(row)) continue
				const fileId = Number((row as HTMLElement).dataset.commentFileId), id = Number((row as HTMLElement).dataset.commentReadId)
				const key = `${fileId}:${id}`
				if (!Number.isSafeInteger(fileId) || fileId <= 0 || !Number.isSafeInteger(id) || id <= 0 || attempted.has(key)) continue
				attempted.add(key)
				batches.set(fileId, [...batches.get(fileId) ?? [], id])
			}
			for (const [fileId, ids] of batches) void acknowledge!(fileId, ids).then(ok => { if (!ok) retry(fileId, ids) }, () => retry(fileId, ids))
			schedule()
		}
		const intersection = new IntersectionObserver(entries => {
			if (disposed || document.hidden || !active()) return
			for (const entry of entries) {
				if (entry.isIntersecting) {
					intersecting.add(entry.target)
					if (!visible.has(entry.target)) visible.set(entry.target, Date.now())
				} else { intersecting.delete(entry.target); visible.delete(entry.target) }
			}
			schedule()
		})
		function sync() {
			if (disposed || document.hidden) return
			const rows = new Set(element!.querySelectorAll('[data-comment-read-id][data-comment-file-id]'))
			for (const row of observed) if (!rows.has(row)) { intersection.unobserve(row); observed.delete(row); intersecting.delete(row); visible.delete(row) }
			for (const row of rows) if (!observed.has(row)) { observed.add(row); intersection.observe(row) }
		}
		function visibilityChanged() {
			clearTimeout(timer); timer = undefined; visible.clear(); observed.clear(); intersecting.clear(); intersection.disconnect()
			if (!document.hidden) sync()
		}
		const mutations = new MutationObserver(sync)
		mutations.observe(element, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-comment-read-id'] })
		document.addEventListener('visibilitychange', visibilityChanged)
		sync()
		onCleanup(() => { disposed = true; clearTimeout(timer); intersection.disconnect(); mutations.disconnect(); document.removeEventListener('visibilitychange', visibilityChanged) })
	}, { flush: 'post' })
}
