declare module 'virtual:proofing-documentation' {
	export const documentation: Readonly<Record<'en' | 'de', Readonly<Record<'user' | 'admin' | 'news' | 'booth', string>>>>
}
