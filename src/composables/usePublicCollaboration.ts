import { onBeforeUnmount, ref, watch } from 'vue'
import type { Ref } from 'vue'
import { t } from '../l10n.ts'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { GuestIdentity, MediaItem } from '../publicTypes.ts'
import { publicFeedbackError } from '../domain/feedbackPermissions.ts'
import { usePublicCollaborationState } from './usePublicCollaborationState.ts'
import { useDeferredMutation } from './useDeferredMutation.ts'
import { resumeGuestSession, useGuestRequest } from './useGuestRequest.ts'
import { usePublicCommentReview } from './usePublicCommentReview.ts'
import { usePublicCollaborationIdentity } from './usePublicCollaborationIdentity.ts'

interface PublicCollaborationOptions {
	token: string
	enabled: boolean
	settings: Ref<GallerySettings>
	mediaItems: Ref<MediaItem[]>
	badgeItems?: Ref<MediaItem[]>
	endpoint(path: string): string
	reloadPage(): Promise<void>
}

export function usePublicCollaboration(options: PublicCollaborationOptions) {
	let disposed = false
	const { guest, collaboration, hydratedIds: collaborationHydratedIds, nonce, restoreIdentity, clearIdentity } = usePublicCollaborationIdentity(options.token, options.enabled)
	const joining = ref(false)
	/** Outcome of the visitor's own action; it stays until the next action. */
	const collaborationError = ref('')
	/** Outcome of the background refresh; the next successful refresh clears it. */
	const syncError = ref('')
	const guestDialogOpen = ref(false)
	async function initializeCollaboration() {
		if (disposed || !options.enabled) return
		// Upload albums run in presentation mode but still need the guest identity for their upload session.
		if (options.settings.value.mode !== 'collaboration') return options.settings.value.delivery.guestUploads ? resumeGuestIdentity() : undefined
		await resumeGuestIdentity()
		await loadCollaboration()
		if (guest.value && nonce.value) guestDialogOpen.value = false
		if (guest.value && nonce.value && deferredMutation.hasPending()) await deferredMutation.complete()
		startCollaborationPolling()
	}

	const resumeGuestIdentity = () => resumeGuestSession<GuestIdentity>(options.endpoint('session'), (identity, restoredNonce) => { if (!disposed) restoreIdentity(identity, restoredNonce) })

	const requestAsGuest = useGuestRequest({
		endpoint: options.endpoint,
		nonce: () => nonce.value,
		clearIdentity,
		resumeIdentity: resumeGuestIdentity,
	})

	async function joinCollaboration(identity: { displayName: string; email: string }) {
		joining.value = true
		collaborationError.value = ''
		try {
			const response = await fetch(options.endpoint('session'), {
				method: 'POST',
				credentials: 'same-origin',
				headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
				body: JSON.stringify({ displayName: identity.displayName, email: identity.email || null }),
			})
			if (disposed) return
			const payload = await response.json().catch(() => ({})) as { guest?: GuestIdentity, nonce?: string, code?: string }
			if (disposed) return
			if (!response.ok || !payload.guest || !payload.nonce) {
				collaborationError.value = payload.code === 'guest_session_limit'
					? t('proofing_gallery', 'This gallery has reached its guest limit. Please contact the photographer.')
					: publicFeedbackError(response.ok ? 0 : response.status, payload.code)
				return
			}
			restoreIdentity(payload.guest, payload.nonce)
			await loadCollaboration()
			guestDialogOpen.value = false
			if (deferredMutation.hasPending()) await deferredMutation.complete()
		} catch {
			collaborationError.value = publicFeedbackError(0)
		} finally {
			joining.value = false
		}
	}

	const { badges: commentBadges, badgeError, refreshBadges } = usePublicCommentReview({
		items: options.badgeItems ?? options.mediaItems,
		nonce,
		request: requestAsGuest,
		enabled: () => options.enabled && options.settings.value.mode === 'collaboration' && options.settings.value.review.comments,
	})

	const { loadCollaboration, startCollaborationPolling } = usePublicCollaborationState({ enabled: options.enabled, settings: options.settings, mediaItems: options.mediaItems, nonce, state: collaboration, hydrated: collaborationHydratedIds, error: syncError, endpoint: options.endpoint, onCommentsChanged: () => { void refreshBadges() } })

	async function mutateCollaboration(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown) {
		return options.enabled && !disposed ? deferredMutation.mutate(path, method, body) : false
	}

	function cancelPendingMutation() { deferredMutation.cancel(); guestDialogOpen.value = false }

	function mutationFailure(path: string, method: string) {
		if (path === 'selections') return t('proofing_gallery', 'Your selection was not sent. Check your connection and try again.')
		if (!path.split('/').includes('comments')) return t('proofing_gallery', 'The review change could not be saved.')
		if (method === 'DELETE') return t('proofing_gallery', 'Could not delete the comment. Try again.')
		if (method === 'PUT') return t('proofing_gallery', 'Could not edit the comment. Check your connection and save again.')
		return t('proofing_gallery', 'Could not send the comment. Check your connection and send again.')
	}

	async function performMutation(path: string, method: 'POST' | 'PUT' | 'DELETE', body?: unknown, mayRecover = true): Promise<boolean> {
		collaborationError.value = ''
		try {
			const response = await requestAsGuest(`collaboration/${path}`, {
				method,
				headers: {
					'Content-Type': 'application/json',
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			}, mayRecover)
			if (!response.ok) {
				const payload = await response.json().catch(() => ({})) as { code?: string; limit?: number }
				if (response.status === 401 || payload.code === 'invalid_nonce') {
					if (!deferredMutation.isCompleting()) return deferredMutation.defer(path, method, body)
				}
				if (response.status === 403) await (payload.code === 'thread_resolved' ? loadCollaboration() : options.reloadPage())
				collaborationError.value = response.status >= 500 ? mutationFailure(path, method) : publicFeedbackError(response.status, payload.code, payload.limit)
				return false
			}
			await loadCollaboration()
			return true
		} catch {
			collaborationError.value = mutationFailure(path, method)
			return false
		}
	}

	const deferredMutation = useDeferredMutation(
		() => !!(guest.value && nonce.value),
		() => { collaborationError.value = ''; guestDialogOpen.value = true },
		performMutation,
	)
	watch(() => options.settings.value.mode, mode => { if (mode === 'collaboration') void initializeCollaboration() })
	onBeforeUnmount(() => {
		disposed = true
		deferredMutation.cancel()
	})
	return { guest, collaboration, commentBadges, badgeError, refreshBadges, nonce, requestAsGuest, clearIdentity, joining, collaborationError, syncError, guestDialogOpen, initializeCollaboration, loadCollaboration, joinCollaboration, mutateCollaboration, cancelPendingMutation }
}
