import { describe, expect, it } from 'vitest'

import type { Gallery } from '../types.ts'
import { availableGallerySettingsSections, availableGalleryWorkspaces, galleryTaskFromHash, galleryWorkspacePath, normalizeGalleryWorkspace } from './gallerySettingsOptions.ts'

function gallery(overrides: Partial<Gallery> = {}): Gallery {
	return {
		id: 7,
		ownerUid: 'owner',
		folderId: 10,
		sourceType: 'folder',
		deliveryMode: 'standard',
		title: 'Gallery',
		slug: 'gallery',
		status: 'published',
		settings: { mode: 'collaboration' } as Gallery['settings'],
		shareToken: 'token',
		createdAt: 1,
		updatedAt: 1,
		archivedAt: null,
		revision: 1,
		purpose: 'proofing',
		workflowState: 'live',
		publishedAt: 1,
		completedAt: null,
		revokedAt: null,
		lifecycleRevokeAt: null,
		lifecycleArchiveAt: null,
		lifecycleNextAt: null,
		source: { type: 'folder', folderId: 10, displayPath: '/Gallery', state: 'readable' },
		mediaSummary: { total: 1, coverFileId: null, coverMimeType: null },
		permissions: { role: 'owner', canEdit: true, canManageAccess: true, canArchive: true },
		effectiveCapabilities: {} as Gallery['effectiveCapabilities'],
		availableCapabilities: {} as Gallery['availableCapabilities'],
		retention: { available: false, configuredTagId: '', assigned: false, lastAction: null },
		...overrides,
	}
}

describe('gallery workspace availability', () => {

	it('keeps owner tools private and exposes history to viewers', () => {
		const ownerWorkspaces = availableGalleryWorkspaces(gallery()).map(item => item.id)
		expect(ownerWorkspaces).toEqual(['overview', 'photos', 'cull', 'design', 'share', 'review', 'settings'])

		const viewerWorkspaces = availableGalleryWorkspaces(gallery({
			permissions: { role: 'viewer', canEdit: false, canManageAccess: false, canArchive: false },
			purpose: 'delivery',
		})).map(item => item.id)
		expect(viewerWorkspaces).toEqual(['overview'])
	})

	it('shows privacy settings to owners in every phase and hides them from viewers', () => {
		const sections = (overrides: Partial<Gallery>) => availableGallerySettingsSections(gallery(overrides)).map(item => item.id)
		expect(sections({ status: 'archived', archivedAt: 2 })).toContain('privacy')
		expect(sections({ permissions: { role: 'viewer', canEdit: false, canManageAccess: false, canArchive: false } })).toEqual([])
		expect(sections({})).toEqual(['general', 'feedback', 'team', 'automation', 'integrations', 'privacy', 'danger'])
	})

	it('gives photo booths a kiosk area and no review', () => {
		const booth = availableGalleryWorkspaces(gallery({ photoBooth: true, purpose: 'delivery' }))
		expect(booth.find(item => item.id === 'share')?.label).toBe('Kiosk & Live Push')
		expect(booth.map(item => item.id)).not.toContain('review')
		expect(availableGallerySettingsSections(gallery({ photoBooth: true })).map(item => item.id)).not.toContain('integrations')
	})

	it('offers integrations for collections so review follow-up has a home', () => {
		expect(availableGallerySettingsSections(gallery({ sourceType: 'collection' })).map(item => item.id)).toContain('integrations')
	})

	it('shows review for deliveries only while clients wait for an answer', () => {
		expect(availableGalleryWorkspaces(gallery({ purpose: 'delivery' })).map(item => item.id)).not.toContain('review')
		const waiting = gallery({ purpose: 'delivery', attention: { openSelections: 1, uploadsAwaitingReview: 0, submittedReviews: 0, overdueReviews: 0, recentComments: 0, expiringLinks: 0, nextLinkExpiryAt: null, lastClientActivityAt: null, needsAttention: true } })
		expect(availableGalleryWorkspaces(waiting).map(item => item.id)).toContain('review')
	})

	it('keeps old deep links working', () => {
		expect(normalizeGalleryWorkspace('privacy')).toBe('settings')
		expect(normalizeGalleryWorkspace('history')).toBe('overview')
		expect(galleryTaskFromHash('#gallery/7/team', 'settings').area).toBe('team')
		expect(galleryTaskFromHash('#gallery/7/settings/danger', 'settings').area).toBe('danger')
		expect(galleryTaskFromHash('#gallery/7/settings/bogus', 'settings').area).toBe('general')
		expect(galleryWorkspacePath(7, 'settings', 'automation')).toBe('#gallery/7/settings/automation')
		expect(galleryWorkspacePath(7, 'settings', 'general')).toBe('#gallery/7/settings')
		expect(galleryWorkspacePath(7, 'review', 'selections', 3)).toBe('#gallery/7/review/selections/3')
	})

	it('hides review outside proofing mode', () => {
		const workspaces = availableGalleryWorkspaces(gallery({
			settings: { mode: 'presentation' } as Gallery['settings'],
		})).map(item => item.id)
		expect(workspaces).not.toContain('review')
	})
})
