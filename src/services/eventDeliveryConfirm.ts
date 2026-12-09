import { t } from '@nextcloud/l10n'

import { confirmAction } from './confirmAction.ts'

/**
 * Asks the photographer to confirm an event delivery round.
 *
 * @param releaseMode How the client links of the round are released
 * @param count Number of recipients that receive a link
 * @param details Timing and invitation consequences shown below the question
 */
export async function confirmEventDelivery(releaseMode: 'now' | 'schedule' | 'draft' | string, count: number, details: string[]): Promise<boolean> {
	const name = releaseMode === 'now'
		? t('proofing_gallery', 'Create {count} private client links and release them now?', { count })
		: releaseMode === 'schedule'
			? t('proofing_gallery', 'Create a scheduled delivery for {count} recipients?', { count })
			: t('proofing_gallery', 'Save a link draft for {count} recipients?', { count })
	const confirmLabel = releaseMode === 'now'
		? t('proofing_gallery', 'Release now')
		: releaseMode === 'schedule' ? t('proofing_gallery', 'Schedule delivery') : t('proofing_gallery', 'Save draft')
	return await confirmAction({ name, details: details.filter(Boolean), confirmLabel })
}
