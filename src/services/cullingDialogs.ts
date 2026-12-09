import { t } from '@nextcloud/l10n'

import { confirmAction, promptText } from './confirmAction.ts'

/** Asks for the name of a saved culling view; null when cancelled. */
export async function promptViewName(): Promise<string | null> {
	return await promptText({
		name: t('proofing_gallery', 'Save view'),
		inputLabel: t('proofing_gallery', 'View name'),
		confirmLabel: t('proofing_gallery', 'Save view'),
	})
}

/** Confirms writing a previewed XMP resolution to the loaded batch. */
export async function confirmXmpApply(): Promise<boolean> {
	return await confirmAction({
		name: t('proofing_gallery', 'Apply the XMP result?'),
		message: t('proofing_gallery', 'Ratings and labels of all loaded photos, including subfolders, are updated as previewed. The image files themselves are never modified.'),
		confirmLabel: t('proofing_gallery', 'Apply result'),
	})
}

/** Confirms copying the previewed client ratings into owner culling. */
export async function confirmGuestSignalApply(): Promise<boolean> {
	return await confirmAction({
		name: t('proofing_gallery', 'Use the client ratings for your culling?'),
		message: t('proofing_gallery', 'Your culling ratings are updated as previewed. XMP sidecar files stay unchanged.'),
		confirmLabel: t('proofing_gallery', 'Use client ratings'),
	})
}
