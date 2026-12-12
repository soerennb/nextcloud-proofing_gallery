import { t } from '../l10n.ts'
import type { Gallery, GalleryPurpose } from '../types.ts'
import { galleryKindLabels } from './galleryKind.ts'

export type GalleryWorkspace = 'overview' | 'photos' | 'cull' | 'design' | 'share' | 'review' | 'settings'

export type GalleryReviewArea = 'round' | 'selections' | 'inbox' | 'reviews' | 'overdue'

export type GallerySettingsSection = 'general' | 'feedback' | 'team' | 'automation' | 'integrations' | 'privacy' | 'danger'

// A review area for the review workspace, a section for settings.
export type GalleryTaskArea = GalleryReviewArea | GallerySettingsSection

export type LegacySettingsTab = 'content' | 'culling' | 'access' | 'feedback' | 'activity' | 'history' | 'team' | 'automation' | 'privacy'

export interface GalleryWorkspaceItem {
	id: GalleryWorkspace
	label: string
	group: 'primary' | 'mode'
}

export interface GallerySettingsSectionItem {
	id: GallerySettingsSection
	label: string
}

// Links from before the settings tab keep working: old tabs open their new place.
const legacyWorkspaceAliases: Record<LegacySettingsTab, GalleryWorkspace> = {
	content: 'photos',
	culling: 'cull',
	access: 'share',
	feedback: 'review',
	activity: 'overview',
	history: 'overview',
	team: 'settings',
	automation: 'settings',
	privacy: 'settings',
}

const legacySettingsSections: Partial<Record<string, GallerySettingsSection>> = { team: 'team', automation: 'automation', privacy: 'privacy' }

export const galleryWorkspaces: GalleryWorkspaceItem[] = [
	{ id: 'overview', label: t('proofing_gallery', 'Overview'), group: 'primary' },
	{ id: 'photos', label: t('proofing_gallery', 'Photos'), group: 'primary' },
	{ id: 'cull', label: t('proofing_gallery', 'Cull'), group: 'mode' },
	{ id: 'design', label: t('proofing_gallery', 'Design'), group: 'primary' },
	{ id: 'share', label: t('proofing_gallery', 'Share'), group: 'primary' },
	{ id: 'review', label: t('proofing_gallery', 'Client results'), group: 'primary' },
	{ id: 'settings', label: t('proofing_gallery', 'Settings'), group: 'primary' },
]

export const gallerySettingsSections: GallerySettingsSectionItem[] = [
	{ id: 'general', label: t('proofing_gallery', 'General') },
	{ id: 'feedback', label: t('proofing_gallery', 'Feedback rules') },
	{ id: 'team', label: t('proofing_gallery', 'Team & notifications') },
	{ id: 'automation', label: t('proofing_gallery', 'Automation') },
	{ id: 'integrations', label: t('proofing_gallery', 'Integrations') },
	{ id: 'privacy', label: t('proofing_gallery', 'Privacy') },
	{ id: 'danger', label: t('proofing_gallery', 'Danger zone') },
]

const workspaceIds = new Set(galleryWorkspaces.map(item => item.id))
const sectionIds = new Set(gallerySettingsSections.map(item => item.id))
const reviewPurposes = ['selection', 'proofing', 'uploads', 'custom']

export function normalizeGalleryWorkspace(value: string | undefined): GalleryWorkspace {
	if (value && value in legacyWorkspaceAliases) return legacyWorkspaceAliases[value as LegacySettingsTab]
	return value && workspaceIds.has(value as GalleryWorkspace) ? value as GalleryWorkspace : 'overview'
}

export function availableGalleryWorkspaces(gallery: Gallery): GalleryWorkspaceItem[] {
	return galleryWorkspaces.filter(item => galleryWorkspaceVisible(item.id, gallery)).map(item => item.id === 'share' && shareLabel(gallery)
		? { ...item, label: shareLabel(gallery) as string }
		: item)
}

function shareLabel(gallery: Gallery): string | null {
	if (gallery.photoBooth) return t('proofing_gallery', 'Kiosk & Live Push')
	return gallery.deliveryMode === 'event' ? t('proofing_gallery', 'Event delivery') : null
}

export function galleryWorkspaceVisible(workspace: GalleryWorkspace, gallery: Gallery): boolean {
	if (workspace === 'photos') return gallery.permissions.role === 'owner'
	if (workspace === 'cull') return gallery.permissions.role === 'owner' && gallery.sourceType === 'folder'
	if (workspace === 'share') return gallery.status !== 'archived' && gallery.permissions.canManageAccess
	if (workspace === 'review') return galleryReviewRelevant(gallery)
	if (workspace === 'design') return gallery.permissions.canEdit
	if (workspace === 'settings') return availableGallerySettingsSections(gallery).length > 0
	return true
}

// Review belongs to galleries that collect decisions; deliveries and presentations have nothing to review.
export function galleryReviewRelevant(gallery: Gallery): boolean {
	const waiting = gallery.attention
		? gallery.attention.submittedReviews + gallery.attention.openSelections + gallery.attention.uploadsAwaitingReview > 0
		: false
	return gallery.settings.mode === 'collaboration' && !gallery.photoBooth && gallery.deliveryMode !== 'event'
		&& (reviewPurposes.includes(gallery.purpose) || waiting)
}

export function availableGallerySettingsSections(gallery: Gallery): GallerySettingsSectionItem[] {
	return gallerySettingsSections.filter(item => gallerySettingsSectionVisible(item.id, gallery))
}

function gallerySettingsSectionVisible(section: GallerySettingsSection, gallery: Gallery): boolean {
	const owner = gallery.permissions.role === 'owner'
	if (section === 'general') return gallery.permissions.canEdit
	if (section === 'feedback') return gallery.permissions.canEdit && gallery.settings.mode === 'collaboration'
	if (section === 'team' || section === 'automation') return gallery.permissions.canManageAccess
	// Review follow-up targets live here; a photo booth shows Live Push in its kiosk area instead.
	if (section === 'integrations') return owner && !gallery.photoBooth && (gallery.sourceType === 'folder' || gallery.settings.mode === 'collaboration')
	if (section === 'privacy') return owner
	return gallery.permissions.canArchive
}

export function normalizeGallerySettingsSection(gallery: Gallery, value: string | undefined): GallerySettingsSection {
	const sections = availableGallerySettingsSections(gallery)
	return sections.find(item => item.id === value)?.id ?? sections[0]?.id ?? 'general'
}

export function galleryWorkspacePath(galleryId: number, workspace: GalleryWorkspace, area: GalleryTaskArea = 'round', linkId?: number | null): string {
	const path = `#gallery/${galleryId}/${workspace}`
	if (workspace === 'settings') return sectionIds.has(area as GallerySettingsSection) && area !== 'general' ? `${path}/${area}` : path
	if (workspace === 'review' && (area !== 'round' || linkId)) return `${path}/${area}${linkId ? `/${linkId}` : ''}`
	if (workspace === 'share' && linkId) return `${path}/link/${linkId}`
	return path
}

export function galleryTaskFromHash(hash: string, workspace: GalleryWorkspace): { area: GalleryTaskArea; linkId: number | null } {
	const [, , segment, area, id] = hash.split('/')
	const linkId = id && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : null
	if (workspace === 'settings') return { area: legacySettingsSections[segment] ?? (sectionIds.has(area as GallerySettingsSection) ? area as GallerySettingsSection : 'general'), linkId: null }
	if (workspace === 'share' && area === 'link') return { area: 'round', linkId }
	if (workspace === 'review' && (area === 'round' || area === 'selections' || area === 'inbox' || area === 'reviews' || area === 'overdue')) return { area, linkId }
	return { area: 'round', linkId: null }
}

// Purposes as the project wizard names them; see galleryKind.ts for event deliveries and photo booths.
export const galleryPurposeLabels: Record<GalleryPurpose, string> = {
	showcase: galleryKindLabels.showcase,
	delivery: galleryKindLabels.delivery,
	selection: galleryKindLabels.selection,
	proofing: galleryKindLabels.proofing,
	uploads: galleryKindLabels.uploads,
	custom: galleryKindLabels.custom,
}

export const publicMetadataOptions = [
	{ value: 'capturedAt', label: t('proofing_gallery', 'Capture date') },
	{ value: 'camera', label: t('proofing_gallery', 'Camera') },
	{ value: 'lens', label: t('proofing_gallery', 'Lens') },
	{ value: 'exposure', label: t('proofing_gallery', 'Exposure settings') },
	{ value: 'title', label: t('proofing_gallery', 'Title') },
	{ value: 'description', label: t('proofing_gallery', 'Description') },
	{ value: 'creator', label: t('proofing_gallery', 'Creator') },
	{ value: 'copyright', label: t('proofing_gallery', 'Copyright') },
] as const
