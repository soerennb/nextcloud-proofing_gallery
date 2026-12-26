import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({ fetchGalleryPrivacy: vi.fn(), scheduleGalleryPurge: vi.fn() }))
const toasts = vi.hoisted(() => ({ showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('../services/galleryPrivacyApi.ts', () => api)
vi.mock('@nextcloud/dialogs', () => toasts)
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

import GalleryArchiveDeletion from './GalleryArchiveDeletion.vue'

const galleries = [{ id: 1, title: 'Anna' }, { id: 2, title: 'Ben' }, { id: 3, title: 'Cleo' }]

function preview(id: number, movable: boolean, scheduled = false) {
	return {
		galleryId: id,
		title: `G${id}`,
		categories: { feedback: 0, access: 0, operations: 0, processing: 0 },
		totalAppRows: 10,
		graceDays: 30,
		originalFilesAffected: false,
		source: { available: movable, reason: movable ? null : 'in_use', path: movable ? `/G${id}` : null, bytes: 0 },
		activeRequest: scheduled ? { id: 9, status: 'scheduled', executeAfter: 1, createdAt: 1, stage: 0, immediate: false, deleteSource: false } : null,
	}
}

describe('GalleryArchiveDeletion', () => {
	beforeEach(() => {
		api.fetchGalleryPrivacy.mockReset()
		api.scheduleGalleryPurge.mockReset()
		toasts.showSuccess.mockReset()
	})

	it('deletes several galleries now, moves only the folders that may go and skips scheduled ones', async () => {
		api.fetchGalleryPrivacy.mockImplementation(async (id: number) => preview(id, id === 1, id === 3))
		api.scheduleGalleryPurge.mockImplementation(async (id: number) => ({ id, status: 'completed', immediate: true }))
		const wrapper = mount(GalleryArchiveDeletion, { props: { galleries } })
		await flushPromises()

		expect(wrapper.text()).toContain('Anna')
		expect(wrapper.text()).toContain('Ben')
		expect(wrapper.text()).not.toContain('Cleo')
		expect(wrapper.text()).toContain('1 galleries are skipped')
		expect(wrapper.text()).toContain('of these galleries are removed.')
		expect(wrapper.text()).toContain('1 of 2 folders can be moved')

		await wrapper.find('input[type="radio"][value="now"]').setValue(true)
		await wrapper.find('input[type="checkbox"]').setValue(true)
		const submit = () => wrapper.find('button[type="submit"]')
		expect(submit().attributes('disabled')).toBeDefined()
		await wrapper.find('input[aria-label="Type the number of galleries (2) to confirm"]').setValue('2')
		expect(submit().attributes('disabled')).toBeUndefined()
		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(api.scheduleGalleryPurge).toHaveBeenCalledTimes(2)
		expect(api.scheduleGalleryPurge).toHaveBeenCalledWith(1, { immediate: true, deleteSource: true })
		expect(api.scheduleGalleryPurge).toHaveBeenCalledWith(2, { immediate: true, deleteSource: false })
		expect(toasts.showSuccess).toHaveBeenCalledWith('2 galleries deleted.')
		expect([...(wrapper.emitted('close')?.[0]?.[0] as number[])].sort()).toEqual([1, 2])
	})

	it('keeps scheduled galleries in the archive', async () => {
		api.fetchGalleryPrivacy.mockImplementation(async (id: number) => preview(id, false))
		api.scheduleGalleryPurge.mockResolvedValue({ status: 'scheduled', immediate: false })
		const wrapper = mount(GalleryArchiveDeletion, { props: { galleries: galleries.slice(0, 2) } })
		await flushPromises()

		expect(wrapper.find('input[type="checkbox"]').attributes('disabled')).toBeDefined()
		await wrapper.find('form').trigger('submit')
		await flushPromises()

		expect(api.scheduleGalleryPurge).toHaveBeenCalledTimes(2)
		expect(wrapper.emitted('close')?.[0]?.[0]).toEqual([])
	})
})
