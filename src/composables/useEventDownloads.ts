import { ref, watch } from 'vue'
import type { Ref } from 'vue'
import { showError } from '@nextcloud/dialogs'
import { t } from '../l10n.ts'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import { confirmAction } from '../services/confirmAction.ts'
import { applyEventDownloadPolicy } from '../services/eventApi.ts'
import type { EventDownloadResult } from '../services/eventApi.ts'

export function useEventDownloads(options: {
	galleryId(): number
	scope(): GallerySettings['delivery']['downloadScope']
	busy: Ref<boolean>
	save(): Promise<boolean>
	refresh(): Promise<void>
}) {
	const result = ref<EventDownloadResult | null>(null)
	watch([options.galleryId, options.scope], () => { result.value = null })

	async function apply(linkId?: number) {
		if (options.busy.value) return
		const galleryId = options.galleryId()
		const scope = options.scope()
		const current = () => galleryId === options.galleryId() && scope === options.scope()
		const previous = result.value
		if (!await confirmTargets(previous, linkId)) return
		if (!current() || options.busy.value) return
		options.busy.value = true
		try {
			if (linkId === undefined && !await options.save()) {
				showError(t('proofing_gallery', 'Save the gallery settings before applying this policy.'))
				return
			}
			if (!current()) return
			const response = await applyEventDownloadPolicy(galleryId, scope, linkId === undefined ? undefined : [linkId])
			if (!current()) return
			result.value = linkId === undefined || !previous ? response : mergeRetry(previous, response, linkId)
			await options.refresh()
		} catch {
			showError(t('proofing_gallery', 'The download policy could not be applied to active links.'))
		} finally {
			options.busy.value = false
		}
	}

	return { result, apply }
}

function mergeRetry(previous: EventDownloadResult, response: EventDownloadResult, linkId: number): EventDownloadResult {
	const replacement = response.results.find(item => item.linkId === linkId)
	if (!replacement) throw new Error('Missing link result')
	const results = previous.results.map(item => item.linkId === linkId ? replacement : item)
	const failed = results.filter(item => item.error).length
	return { ...previous, results, failed, updated: results.length - failed }
}

async function confirmTargets(previous: EventDownloadResult | null, linkId?: number): Promise<boolean> {
	if (linkId !== undefined) return previous?.results.some(item => item.linkId === linkId && item.error !== null) ?? false
	return confirmAction({
		name: t('proofing_gallery', 'Apply downloads to every active link?'),
		message: t('proofing_gallery', 'Successful changes are kept. You can retry failed links individually.'),
		confirmLabel: t('proofing_gallery', 'Apply to all links'),
	})
}
