import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ fetchGalleryPrivacy: vi.fn(), scheduleGalleryPurge: vi.fn() }))
vi.mock('../services/galleryPrivacyApi.ts', () => api)
vi.mock('@nextcloud/dialogs', () => ({ showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@nextcloud/l10n', () => ({
	t: (_app: string, text: string, values: Record<string, string | { value: string }> = {}) => text.replace(/\{(\w+)\}/g, (_match, key) => {
		const value = values[key]
		return typeof value === 'object' ? value.value : value ?? ''
	}),
	n: (_app: string, _one: string, other: string, count: number) => other.replace('%n', String(count)),
}))
vi.mock('@nextcloud/vue/components/NcDialog', () => ({
	default: {
		props: ['name'],
		emits: ['submit', 'update:open'],
		template: '<form @submit.prevent="$emit(\'submit\')"><h2>{{ name }}</h2><slot /><slot name="actions" /></form>',
	},
}))
vi.mock('@nextcloud/vue/components/NcButton', () => ({
	default: {
		props: ['variant', 'type', 'disabled'],
		emits: ['click'],
		template: '<button :type="type || \'button\'" :disabled="disabled" @click="$emit(\'click\')"><slot /></button>',
	},
}))
vi.mock('@nextcloud/vue/components/NcTextField', () => ({
	default: {
		props: ['modelValue', 'label'],
		emits: ['update:modelValue'],
		template: '<input :aria-label="label" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)">',
	},
}))
vi.mock('@nextcloud/vue/components/NcCheckboxRadioSwitch', () => ({
	default: {
		props: ['modelValue', 'type', 'value', 'disabled', 'name'],
		emits: ['update:modelValue'],
		template: `<label><input :type="type === 'radio' ? 'radio' : 'checkbox'" :value="value" :disabled="disabled"
			:checked="type === 'radio' ? modelValue === value : modelValue"
			@change="$emit('update:modelValue', type === 'radio' ? value : $event.target.checked)"><slot /></label>`,
	},
}))

import GalleryDeleteDialog from './GalleryDeleteDialog.vue'

function preview(source: { available: boolean; reason: string | null; path: string; bytes: number } = { available: true, reason: null, path: '/Shoots/Anna', bytes: 5 * 1024 * 1024 }) {
	return {
		galleryId: 4,
		title: 'Anna & Ben',
		categories: { feedback: 3, access: 2, operations: 0, processing: 7 },
		totalAppRows: 12,
		graceDays: 30,
		originalFilesAffected: false,
		source,
		activeRequest: null,
	}
}

describe('GalleryDeleteDialog', () => {
	beforeEach(() => {
		api.fetchGalleryPrivacy.mockReset()
		api.scheduleGalleryPurge.mockReset()
	})

	it('schedules a cancellable deletion without asking for the title', async () => {
		api.fetchGalleryPrivacy.mockResolvedValue(preview())
		api.scheduleGalleryPurge.mockResolvedValue({ id: 9, status: 'scheduled', immediate: false, deleteSource: false, executeAfter: 1_900_000_000 })
		const wrapper = mount(GalleryDeleteDialog, { props: { galleryId: 4 } })
		await flushPromises()

		expect(wrapper.text()).toContain('All client feedback, selections, links, upload history and cached previews of this gallery are removed.')
		expect(wrapper.find('input[aria-label="Type the gallery title to confirm"]').exists()).toBe(false)
		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(api.scheduleGalleryPurge).toHaveBeenCalledWith(4, { immediate: false, deleteSource: false })
		expect(wrapper.emitted('close')?.[0]?.[0]).toMatchObject({ id: 9, immediate: false })
	})

	it('asks for the exact title before deleting now with the source folder', async () => {
		api.fetchGalleryPrivacy.mockResolvedValue(preview())
		api.scheduleGalleryPurge.mockResolvedValue({ id: 9, status: 'completed', immediate: true, deleteSource: true, executeAfter: 1 })
		const wrapper = mount(GalleryDeleteDialog, { props: { galleryId: 4 } })
		await flushPromises()

		await wrapper.find('input[type="radio"][value="now"]').setValue(true)
		await wrapper.find('input[type="checkbox"]').setValue(true)
		expect(wrapper.text()).toContain('/Shoots/Anna (5 MB)')
		const submit = () => wrapper.find('button[type="submit"]')
		expect(submit().text()).toBe('Delete now')
		expect(submit().attributes('disabled')).toBeDefined()

		await wrapper.find('input[aria-label="Type the gallery title to confirm"]').setValue('Anna')
		expect(submit().attributes('disabled')).toBeDefined()
		await wrapper.find('input[aria-label="Type the gallery title to confirm"]').setValue('Anna & Ben')
		expect(submit().attributes('disabled')).toBeUndefined()
		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(api.scheduleGalleryPurge).toHaveBeenCalledWith(4, { immediate: true, deleteSource: true })
	})

	it('explains why the source folder cannot be deleted', async () => {
		api.fetchGalleryPrivacy.mockResolvedValue(preview({ available: false, reason: 'in_use', path: '/Shoots', bytes: 0 }))
		const wrapper = mount(GalleryDeleteDialog, { props: { galleryId: 4 } })
		await flushPromises()

		expect(wrapper.find('input[type="checkbox"]').attributes('disabled')).toBeDefined()
		expect(wrapper.text()).toContain('Another gallery or collection uses this folder')
	})
})
