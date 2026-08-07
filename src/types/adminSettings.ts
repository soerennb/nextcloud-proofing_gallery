export interface AdminInstanceSettings {
	access: Record<string, string[]>
	features: Record<string, boolean>
	workflow: { defaultPurpose: string }
	branding: { studioName: string; accentColor: string; logoAssetId: string | null }
	media: { videoTranscoding: boolean; ffmpegPath: string; transcodeConcurrency: number; transcodePreset: string }
	semantic: { provider: string; endpoint: string; model: string; scope: string; externalTransfer: boolean }
	livePush: { enabled: boolean }
	customDomains: { enabled: boolean }
}

export interface AdminSettingsState {
	instanceSettings: AdminInstanceSettings
	policies: Record<string, number>
	galleryDefaults: {
		publicLocale: string
		presentation: { theme: string; layout: string }
		delivery: { downloadScope: string }
	}
	coreSharing: Record<string, boolean>
	health: {
		cleanup: { state: string; lastRunAt: number | null }
		integrations: { outbox: { pending: number } }
	}
	customDomains: Array<{
		id: number
		domain: string
		galleryTitle?: string
		linkName?: string
		verificationName: string
		verificationValue: string
		status: string
	}>
}
