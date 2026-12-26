import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
	createProject: vi.fn(),
	fetchPresets: vi.fn(),
	fetchUserPreferences: vi.fn(),
	updateUserPreferences: vi.fn(),
}))
const pickNodes = vi.hoisted(() => vi.fn())

vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string) => text }))
vi.mock('@nextcloud/dialogs', () => {
	const builder: Record<string, unknown> = { pickNodes }
	for (const method of ['setMultiSelect', 'allowDirectories', 'setType', 'setCanPick', 'build']) builder[method] = () => builder
	return { FilePickerType: { Choose: 1 }, getFilePickerBuilder: () => builder, showError: vi.fn() }
})
vi.mock('@nextcloud/vue/components/NcDialog', () => ({
	default: { props: ['name', 'open'], template: '<form><slot /><slot name="actions" /></form>' },
}))
vi.mock('@nextcloud/vue/components/NcButton', () => ({
	default: { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' },
}))
vi.mock('./StudioTextField.vue', () => ({ default: { template: '<input>' } }))
vi.mock('./KioskGallerySetup.vue', () => ({ default: { template: '<div />' } }))
vi.mock('../services/galleryApi.ts', () => api)

import CreateGalleryModal from './CreateGalleryModal.vue'

const preferences = {
	effectiveCapabilities: { galleryCreation: { allowed: true } },
	instanceDefaultPurpose: 'delivery',
	preferences: { defaultPurpose: 'proofing', designPresetId: null, parentFolder: { id: 7, name: 'Stored parent' } },
}

function mountWithPendingPreferences() {
	let respond = () => {}
	api.fetchUserPreferences.mockReturnValue(new Promise(resolve => { respond = () => resolve(preferences) }))
	const wrapper = mount(CreateGalleryModal, { props: { show: true }, attachTo: document.body, global: { stubs: { transition: true } } })
	const radio = (value: string) => wrapper.find<HTMLInputElement>(`input[type="radio"][value="${value}"]`)
	const press = (label: string) => wrapper.findAll('button').find(button => button.text().includes(label))!.trigger('click')
	return { wrapper, radio, press, respond: async () => { respond(); await flushPromises() } }
}

describe('CreateGalleryModal with late preferences', () => {
	beforeEach(() => {
		document.body.innerHTML = ''
		localStorage.clear()
		vi.clearAllMocks()
		api.fetchPresets.mockResolvedValue([])
		api.updateUserPreferences.mockResolvedValue(undefined)
	})

	it('applies the preferred job while nothing was chosen', async () => {
		const { radio, respond } = mountWithPendingPreferences()
		expect(radio('delivery').element.checked).toBe(true)
		await respond()
		expect(radio('proofing').element.checked).toBe(true)
	})

	it.each(['uploads', 'delivery'])('keeps the clicked job %s', async purpose => {
		const { radio, respond } = mountWithPendingPreferences()
		await radio(purpose).trigger('click')
		await respond()
		expect(radio(purpose).element.checked).toBe(true)
	})

	it('keeps the job after continuing with the preselected one', async () => {
		const { wrapper, press, respond } = mountWithPendingPreferences()
		await press('Continue with')
		await respond()
		expect(wrapper.find('.selected-purpose h2').text()).toBe('Deliver finished photos')
	})

	it('uses the preferred job again after the dialog was closed', async () => {
		const { wrapper, radio, respond } = mountWithPendingPreferences()
		await radio('uploads').trigger('click')
		await respond()
		await wrapper.setProps({ show: false })
		expect(radio('proofing').element.checked).toBe(true)
	})

	it('keeps a parent folder picked in the meantime', async () => {
		pickNodes.mockResolvedValue([{ fileid: 42, displayname: 'Picked parent' }])
		const { wrapper, radio, press, respond } = mountWithPendingPreferences()
		await radio('uploads').trigger('click')
		await press('Continue with')
		await wrapper.find('.new-folder-fields button').trigger('click')
		await flushPromises()
		expect(wrapper.text()).toContain('Picked parent')
		await respond()
		expect(wrapper.text()).toContain('Picked parent')
		expect(wrapper.text()).not.toContain('Stored parent')
	})
})
