import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import PublicCompareLightTable from './PublicCompareLightTable.vue'
import type { MediaItem } from '../publicTypes.ts'
vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string) => text }))

const item = (id: number, name: string, width: number, height: number) => ({ id, name, width, height, mime: 'image/jpeg' }) as unknown as MediaItem
const previewUrl = (media: MediaItem) => `/preview/${media.id}`

describe('mobile compare light table', () => {
	afterEach(() => { Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 }) })
	function mountMobile(items: MediaItem[]) {
		Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
		return mount(PublicCompareLightTable, { props: { showFilenames: true, items, previewUrl } })
	}

	it('shows photo A on the left of the divider, matching its label', () => {
		const wrapper = mountMobile([item(5, '05-first.jpg', 3000, 2000), item(7, '07-second.jpg', 3000, 2000)])
		const clipped = wrapper.get('.compare-table__ab-image--top img')
		expect(clipped.attributes('src')).toBe('/preview/5')
		expect(wrapper.get('.compare-table__label--a').text()).toBe('A')
		expect(wrapper.get('.compare-table__names').text()).toContain('A 05-first.jpg')
		wrapper.unmount()
	})

	it('falls back to the stacked grid when the frames do not line up', () => {
		const wrapper = mountMobile([item(5, 'portrait.jpg', 2000, 3000), item(7, 'landscape.jpg', 3000, 2000)])
		expect(wrapper.find('.compare-table__ab').exists()).toBe(false)
		expect(wrapper.findAll('.compare-table__grid figure')).toHaveLength(2)
		wrapper.unmount()
	})
})
