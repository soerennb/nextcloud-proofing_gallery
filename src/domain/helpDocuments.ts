// Studio routes that open the help view, and the document each one shows.
export const helpDocuments = { '#help': 'user', '#whats-new': 'news', '#photo-booth-guide': 'booth' } as const
export type HelpDocument = typeof helpDocuments[keyof typeof helpDocuments]

export function helpDocumentFor(hash: string): HelpDocument | null {
	return Object.hasOwn(helpDocuments, hash) ? helpDocuments[hash as keyof typeof helpDocuments] : null
}
