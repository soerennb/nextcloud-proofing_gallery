import { describe, expect, it, vi } from 'vitest'

vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string) => text }))

import { publicLightboxSlide } from './publicLightboxSlide.ts'
import { versionedPreviewUrl } from './mediaPreviewUrl.ts'
import type { MediaItem } from '../publicTypes.ts'

const item = { id: 7, name: 'portrait.jpg', mimeType: 'image/jpeg' } as MediaItem

describe('public lightbox slides', () => {
	it('uses media dimensions when the visitor opens a photo before the grid loads', () => {
		const slide = publicLightboxSlide({ ...item, width: 800, height: 1600 }, 0, {
			dimensions: {},
			initialIndex: 0,
			previewUrl: () => '/preview',
			streamUrl: () => '',
		})

		expect(slide.width).toBe(1200)
		expect(slide.height).toBe(2400)
	})

	it('paints the cached grid preview beneath the large image', () => {
		const slide = publicLightboxSlide(item, 0, {
			dimensions: { 7: { width: 2000, height: 3000 } },
			initialIndex: 1,
			previewUrl: (media, width, height, mode) => `/preview/${media.id}?x=${width}&y=${height}&mode=${mode}`,
			streamUrl: () => '',
		})

		expect(slide.html).toContain('class="proofing-zoom-placeholder" src="/preview/7?x=900&amp;y=900&amp;mode=fit"')
		expect(slide.html).toContain('class="pswp__img proofing-zoom-image" src="/preview/7?x=2400&amp;y=2400&amp;mode=fit"')
		expect(slide.html!.indexOf('proofing-zoom-placeholder')).toBeLessThan(slide.html!.indexOf('proofing-zoom-image'))
		expect(slide.width).toBe(1600)
		expect(slide.height).toBe(2400)
	})
	it('uses the current source version for both the placeholder and the full image', () => {
		const current = { ...item, etag: 'version /?&' }
		const slide = publicLightboxSlide(current, 0, {
			dimensions: {}, initialIndex: 0,
			previewUrl: (media, width) => versionedPreviewUrl(`/preview/${media.id}?x=${width}`, media.etag),
			streamUrl: () => '',
		})
		const container = document.createElement('div')
		container.innerHTML = slide.html!
		const images = [...container.querySelectorAll('img')].map(image => new URL(image.getAttribute('src')!, 'https://example.test'))
		expect(images.map(url => url.searchParams.get('x'))).toEqual(['900', '2400'])
		expect(images.map(url => url.searchParams.get('v'))).toEqual([current.etag, current.etag])
	})

})
