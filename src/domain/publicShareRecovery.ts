import { t } from '../l10n.ts'

export type PublicShareRecovery = 'restored' | 'replaced' | null
export interface ShareRecoveryChoices { password: string; expiresAt: string; recoverMissingShare: true }

export function missingPublicShare(error: unknown): boolean {
	if (typeof error !== 'object' || error === null || !('response' in error)) return false
	const response = (error as { response?: { status?: number; data?: { code?: string } } }).response
	return response?.status === 409 && response.data?.code === 'public_share_missing'
}

export function rejectedPassword(error: unknown): boolean {
	return (error as { response?: { data?: { code?: string } } } | null)?.response?.data?.code === 'password_rejected'
}

export function shareRecoveryMessage(recovery: PublicShareRecovery | undefined): string | null {
	if (recovery === 'restored') return t('proofing_gallery', 'The previous share was removed. Your gallery URL has been restored.')
	if (recovery === 'replaced') return t('proofing_gallery', 'The previous share was removed. A new gallery URL was created.')
	return null
}

type ReadinessCheck = { code: string; state: string }

function notReadyMessage(checks: ReadinessCheck[] | undefined): string | null {
	const blocked = checks?.find(check => check.state === 'blocked')?.code
	if (blocked === 'source_readable') return t('proofing_gallery', 'The photo source is unavailable. Choose another folder, then set up the link again.')
	if (blocked === 'media_available') return t('proofing_gallery', 'Add at least one photo or video before publishing.')
	if (blocked === 'publishing_allowed') return t('proofing_gallery', 'Publishing is disabled.')
	if (blocked === 'artwork_scoped') return t('proofing_gallery', 'Choose artwork that is available to this gallery.')
	return null
}

export function publicShareError(error: unknown, fallback: string): string {
	if (typeof error !== 'object' || error === null || !('response' in error)) return fallback
	const data = (error as { response?: { data?: { code?: string; message?: string; checks?: ReadinessCheck[] } } }).response?.data
	return (data?.code === 'gallery_not_ready' ? notReadyMessage(data.checks) : null) || data?.message || fallback
}
