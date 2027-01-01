import { n, t } from '../l10n.ts'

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

// What still has to change before a selection fits the round, or '' when it fits.
export function selectionCorrection(count: number, rules: SelectionRules): string {
	const state = selectionProgress(count, rules)
	if (state === 'low') return n('proofing_gallery', 'Choose %n more photo to send.', 'Choose %n more photos to send.', rules.minimum - count)
	if (state === 'high') return n('proofing_gallery', 'Remove %n photo to send.', 'Remove %n photos to send.', count - rules.maximum)
	return ''
}

// Whether a selection is below, within or above the round's limits.
export function selectionProgress(count: number, { minimum, maximum }: SelectionRules): 'low' | 'ok' | 'high' {
	if (minimum && count < minimum) return 'low'
	if (maximum && count > maximum) return 'high'
	return 'ok'
}
