import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import SelectionManager from './SelectionManager.vue'

const api = vi.hoisted(() => ({
	fetchOwnerSelections: vi.fn(),
	deleteOwnerSelection: vi.fn(),
	exportOwnerSelectionXmp: vi.fn(),
	fetchOwnerSelectionExportPreview: vi.fn(),
	ownerPreviewUrl: vi.fn(() => ''),
	ownerSelectionExportUrl: vi.fn(() => ''),
	updateOwnerSelection: vi.fn(),
	fetchStoryMedia: vi.fn(async () => ({ items: [], missingIds: [] })),
}))
vi.mock('../services/galleryApi.ts', () => api)
vi.mock('./OwnerPhotoViewer.vue', () => ({ default: { template: '<span />' } }))
vi.mock('../services/confirmAction.ts', () => ({ confirmAction: vi.fn() }))
vi.mock('@nextcloud/dialogs', () => ({ showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@nextcloud/l10n', () => ({
	t: (_app: string, text: string, values: Record<string, string> = {}) => text.replace(/\{(\w+)\}/g, (_match, key) => String(values[key] ?? '')),
	n: (_app: string, _one: string, other: string, count: number) => other.replace('%n', String(count)),
	getCanonicalLocale: () => 'en-US',
}))
const { stub } = vi.hoisted(() => ({ stub: (tag: string) => ({ default: { template: `<${tag}><slot /></${tag}>` } }) }))
vi.mock('@nextcloud/vue/components/NcButton', () => stub('button'))
vi.mock('@nextcloud/vue/components/NcEmptyContent', () => stub('div'))
vi.mock('@nextcloud/vue/components/NcLoadingIcon', () => stub('span'))
vi.mock('@nextcloud/vue/components/NcTextField', () => stub('label'))
vi.mock('./GalleryActionsMenu.vue', () => stub('div'))

const selection = (id: string, status: 'open' | 'submitted' | 'completed') => ({ id, reviewLocked: status === 'submitted', name: `Selection ${id}`, message: '', status, fileIds: [1], updatedAt: 1797152400, author: 'Client' })

describe('selection manager', () => {
	it('renames a review submission without sending its status', async () => {
		api.fetchOwnerSelections.mockResolvedValue({ items: [selection('a', 'submitted')], total: 1, counts: { open: 1, completed: 0, all: 1 }, nextCursor: null })
		const wrapper = mount(SelectionManager, { props: { galleryId: 1, editable: true } })
		await flushPromises()
		await wrapper.findAll('button').find(button => button.text() === 'Rename')!.trigger('click')
		wrapper.findComponent({ name: 'StudioTextField' }).vm.$emit('update:modelValue', 'New title')
		await wrapper.find('form').trigger('submit')
		await flushPromises()
		expect(api.updateOwnerSelection).toHaveBeenCalledWith(1, 'a', { name: 'New title' })
		expect(wrapper.find('h3').text()).toBe('New title')
		wrapper.unmount()
	})

	it('lists everything a client sent and the photographer has not completed under Open, review submissions first', async () => {
		api.fetchOwnerSelections.mockResolvedValue({ items: [selection('b', 'submitted'), selection('a', 'open')], total: 2, counts: { open: 2, completed: 1, all: 3 }, nextCursor: null })
		const wrapper = mount(SelectionManager, { props: { galleryId: 1, editable: true } })
		await flushPromises()
		const filters = wrapper.findAll('.selection-manager__filters button').map(button => button.text().replace(/\s+/g, ' '))
		expect(filters).toEqual(['Open 2', 'Completed 1', 'All 3'])
		expect(wrapper.findAll('h3').map(heading => heading.text())).toEqual(['Selection b', 'Selection a'])
		const [submitted, open] = wrapper.findAll('.selection-card__head')
		expect(submitted.text()).not.toContain('Mark selection completed')
		expect(submitted.text()).not.toContain('Delete')
		expect(submitted.text()).toContain('Rename')
		expect(open.text()).toContain('Mark selection completed')
		expect(open.text()).toContain('Delete')
		expect(wrapper.findAll('.selection-card__status').map(status => status.text())).toEqual(['Submitted for decision', 'Open'])
	})
})

it('uses all-page counts, ignores outdated pages and refreshes the current filter', async () => {
	const counts = { open: 51, completed: 50, all: 101 }
	const first = { items: [selection('old', 'submitted')], total: 51, counts, nextCursor: 'next' }
	api.fetchOwnerSelections.mockResolvedValue(first)
	const wrapper = mount(SelectionManager, { props: { galleryId: 7, editable: true } })
	await flushPromises()
	expect(wrapper.text()).toContain('1 of 51 selections')
	const filters = () => wrapper.findAll('.selection-manager__filters button')
	expect(filters()[1].text()).toContain('50')
	let finish!: (page: typeof first) => void
	api.fetchOwnerSelections.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
	await filters()[1].trigger('click')
	expect(wrapper.find('h3').exists()).toBe(false)
	api.fetchOwnerSelections.mockResolvedValueOnce({ ...first, items: [selection('new', 'open')], total: 101 })
	await filters()[2].trigger('click')
	await flushPromises()
	finish(first)
	await flushPromises()
	expect(wrapper.find('h3').text()).toBe('Selection new')
	api.fetchOwnerSelections.mockResolvedValueOnce({ ...first, items: [selection('last', 'completed')], nextCursor: null })
	await wrapper.findAll('button').find(button => button.text() === 'Load more')!.trigger('click')
	await flushPromises()
	expect(api.fetchOwnerSelections).toHaveBeenLastCalledWith(7, 'next', undefined, 'all', expect.anything())
	expect(wrapper.findAll('h3')).toHaveLength(2)
	api.fetchOwnerSelections.mockResolvedValueOnce({ items: [], total: 0, counts: { open: 0, all: 50, completed: 50 }, nextCursor: null })
	await filters()[0].trigger('click')
	await flushPromises()
	expect(wrapper.text()).toContain('No open selections')
	expect(filters()).toHaveLength(3)
	vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
	document.dispatchEvent(new Event('visibilitychange'))
	await flushPromises()
	expect(wrapper.find('h3').text()).toBe('Selection old')
	await wrapper.setProps({ linkId: 42 })
	await flushPromises()
	expect(api.fetchOwnerSelections).toHaveBeenLastCalledWith(7, null, 42, 'all', expect.anything())
	wrapper.unmount()
	vi.restoreAllMocks()
})
