import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string) => text }))
vi.mock('@nextcloud/vue/components/NcDialog', () => ({
	default: {
		props: ['name', 'buttons'],
		emits: ['closing', 'update:open'],
		template: `<form @submit.prevent>
			<h2>{{ name }}</h2><slot />
			<div class="dialog__actions">
				<button v-for="button in buttons" :key="button.label" :type="button.type || 'button'"
					:data-variant="button.variant" :disabled="button.disabled"
					@click="$emit('closing', button.callback?.())">{{ button.label }}</button>
			</div>
			<button class="dismiss" type="button" @click="$emit('update:open', false)" />
		</form>`,
	},
}))
vi.mock('@nextcloud/vue/components/NcTextField', () => ({
	default: {
		props: ['modelValue', 'label'],
		emits: ['update:modelValue'],
		template: '<input :aria-label="label" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)">',
	},
}))

import ConfirmActionDialog from './ConfirmActionDialog.vue'

describe('ConfirmActionDialog', () => {
	it('confirms once with an error-styled button for destructive actions', async () => {
		const wrapper = mount(ConfirmActionDialog, { props: { name: 'Revoke link?', message: 'Guests lose access.', confirmLabel: 'Revoke link', destructive: true } })
		const confirm = wrapper.find('button[type="submit"]')
		expect(confirm.attributes('data-variant')).toBe('error')
		expect(wrapper.text()).toContain('Guests lose access.')
		await confirm.trigger('click')
		expect(wrapper.emitted('close')).toBeUndefined()
		await wrapper.find('button.dismiss').trigger('click')
		expect(wrapper.emitted('close')).toEqual([[true]])
	})

	it('resolves false when dismissed with Escape or the close button', async () => {
		const wrapper = mount(ConfirmActionDialog, { props: { name: 'Delete?', confirmLabel: 'Delete' } })
		await wrapper.find('button.dismiss').trigger('click')
		expect(wrapper.emitted('close')).toEqual([[false]])
	})

	it('returns trimmed text, blocks empty input and returns null on cancel', async () => {
		const wrapper = mount(ConfirmActionDialog, { props: { name: 'New folder', inputLabel: 'Folder name', confirmLabel: 'Create folder' } })
		expect(wrapper.find('button[type="submit"]').attributes('disabled')).toBeDefined()
		await wrapper.find('input').setValue('  Finals  ')
		await wrapper.find('button[type="submit"]').trigger('click')
		await wrapper.find('button.dismiss').trigger('click')
		expect(wrapper.emitted('close')).toEqual([['Finals']])

		const cancelled = mount(ConfirmActionDialog, { props: { name: 'New folder', inputLabel: 'Folder name', confirmLabel: 'Create folder' } })
		await cancelled.findAll('button').find(button => button.text() === 'Cancel')!.trigger('click')
		await cancelled.find('button.dismiss').trigger('click')
		expect(cancelled.emitted('close')).toEqual([[null]])
	})

	it('cancels with Escape from inside the text field', async () => {
		const wrapper = mount(ConfirmActionDialog, { props: { name: 'New folder', inputLabel: 'Folder name', confirmLabel: 'Create folder' } })
		await wrapper.find('input').trigger('keydown', { key: 'Escape' })
		await wrapper.find('button.dismiss').trigger('click')
		expect(wrapper.emitted('close')).toEqual([[null]])
	})

	it('accepts an empty answer when allowed', async () => {
		const wrapper = mount(ConfirmActionDialog, { props: { name: 'Move', inputLabel: 'Folder', confirmLabel: 'Move files', allowEmpty: true } })
		await wrapper.find('button[type="submit"]').trigger('click')
		await wrapper.find('button.dismiss').trigger('click')
		expect(wrapper.emitted('close')).toEqual([['']])
	})
})
