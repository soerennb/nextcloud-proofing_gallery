import { n, t } from '@nextcloud/l10n'

export interface SelectionRules { minimum: number; maximum: number }

// Customer wording for the photo count a review round asks for, or '' without limits.
export function selectionRangeLabel({ minimum, maximum }: SelectionRules): string {
	if (minimum && maximum) {
		return minimum === maximum
			? n('proofing_gallery', 'Choose %n photo', 'Choose %n photos', minimum)
			: t('proofing_gallery', 'Choose {minimum}–{maximum} photos', { minimum, maximum })
	}
	if (minimum) return n('proofing_gallery', 'Choose at least %n photo', 'Choose at least %n photos', minimum)
	if (maximum) return n('proofing_gallery', 'Choose up to %n photo', 'Choose up to %n photos', maximum)
	return ''
}

// Whether a selection is below, within or above the round's limits.
export function selectionProgress(count: number, { minimum, maximum }: SelectionRules): 'low' | 'ok' | 'high' {
	if (minimum && count < minimum) return 'low'
	if (maximum && count > maximum) return 'high'
	return 'ok'
}
