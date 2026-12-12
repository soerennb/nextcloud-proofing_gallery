import { describe, expect, it } from 'vitest'
import { publicPreviewPath, versionedPreviewUrl } from './mediaPreviewUrl.ts'

describe('source-versioned previews', () => {
	it('changes image identity only when its source version changes, at thumbnail and detail sizes', () => {
		for (const size of [160, 400, 900, 2400]) {
			const path = `/preview/7?x=${size}&y=${size}&mode=fit`
			const first = versionedPreviewUrl(path, 'old')
			expect(versionedPreviewUrl(path, 'old')).toBe(first)
			const next = new URL(versionedPreviewUrl(path, 'new /?&'), 'https://example.test')
			expect(next.pathname).toBe('/preview/7')
			expect(next.searchParams.get('v')).toBe('new /?&')
			expect(next.searchParams.get('x')).toBe(String(size))
			expect(next.searchParams.get('mode')).toBe('fit')
			expect(next.pathname + next.search).not.toBe(first)
		}
	})
	it('moves ID-only and older payloads off legacy cached URLs with a stable revalidation URL', () => {
		expect(versionedPreviewUrl('/preview/7')).toBe('/preview/7?v=current')
		expect(versionedPreviewUrl('/preview/7?mode=fit', '')).toBe('/preview/7?mode=fit&v=current')
	})
	it('builds the public preview path with its version', () => {
		expect(publicPreviewPath(7, 'abc', 900, 900, 'fit')).toBe('media/7/preview?x=900&y=900&mode=fit&v=abc')
	})
})
