import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createDefaultGallerySettings } from '../domain/gallerySettings.ts'
import type { EffectiveCapabilities } from '../types.ts'
import FeedbackPermissionFields from './FeedbackPermissionFields.vue'

vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, message: string, values?: { features: string }) => message.replace('{features}', values?.features ?? '') }))
vi.mock('@nextcloud/vue/components/NcCheckboxRadioSwitch', () => ({ default: {
	props: ['modelValue', 'disabled'],
	emits: ['update:modelValue'],
	template: '<label><input type="checkbox" :checked="modelValue" :disabled="disabled" @change="$emit(\'update:modelValue\', $event.target.checked)"><slot /></label>',
} }))

function fixture() {
	const settings = createDefaultGallerySettings()
	settings.mode = 'collaboration'
	const availableCapabilities = Object.fromEntries(['likes', 'colors', 'comments', 'annotations', 'selections', 'guestRatings'].map(feature => [feature, { allowed: true, reason: null }])) as EffectiveCapabilities
	return { settings, permissions: settings.review, availableCapabilities, context: 'gallery' as const }
}

describe('FeedbackPermissionFields', () => {
	it('shows administrative restrictions for ratings and decisions without overwriting saved values', () => {
		const props = fixture()
		props.settings.review.ratings = true
		props.availableCapabilities.guestRatings.allowed = false
		const wrapper = mount(FeedbackPermissionFields, { props })
		expect(wrapper.findAll('.feedback-permission-field')).toHaveLength(4)
		expect(wrapper.text()).toContain('Star ratings, Pick or reject')
		expect(props.settings.review.ratings).toBe(true)
	})

	it('describes every option and connects each hint to its switch', () => {
		const props = fixture()
		props.settings.review.selections = false
		const fields = mount(FeedbackPermissionFields, { props }).findAll('.feedback-permission-field')
		expect(fields).toHaveLength(6)
		for (const [index, phrase] of ['heart', 'whole photo', 'specific detail', 'named selection', 'five stars', 'set aside'].entries()) {
			const field = fields[index]
			expect(field.get('p').text()).toContain(phrase)
			expect(field.get('label').attributes('aria-describedby')).toBe(field.get('p').attributes('id'))
		}
	})

	it('allows enabling gallery ratings and preparing link rights while the gallery feature is off', async () => {
		const props = fixture()
		const gallery = mount(FeedbackPermissionFields, { props })
		await gallery.findAll('input')[4].setValue(true)
		expect(gallery.emitted('change')).toEqual([['ratings', true]])
		const link = mount(FeedbackPermissionFields, { props: { ...props, context: 'link' } })
		expect(link.findAll('input')[4].attributes('disabled')).toBeUndefined()
		expect(link.findAll('.feedback-permission-field')[4].text()).toContain('Disabled in the gallery')
	})

	it('makes inherited permissions read-only and explains comment prerequisites', () => {
		const props = fixture()
		const inherited = mount(FeedbackPermissionFields, { props: { ...props, inherited: true, context: 'link' } })
		expect(inherited.findAll('input').every(input => input.attributes('disabled') !== undefined)).toBe(true)
		props.settings.review.comments = false
		const wrapper = mount(FeedbackPermissionFields, { props })
		expect(wrapper.findAll('.feedback-permission-field')[2].text()).toContain('Enable comments')
		expect(wrapper.findAll('input')[2].attributes('disabled')).toBeDefined()
	})

	it('shows likes as off while selections replace the heart, and says why', () => {
		const props = fixture()
		const wrapper = mount(FeedbackPermissionFields, { props })
		expect(wrapper.text()).not.toContain('Color labels')
		const likes = wrapper.findAll('.feedback-permission-field')[0]
		expect(likes.text()).toContain('Off while saved selections are on')
		expect(likes.find('input').attributes('disabled')).toBeDefined()
		expect((likes.find('input').element as HTMLInputElement).checked).toBe(false)
		props.settings.review.selections = false
		const free = mount(FeedbackPermissionFields, { props }).findAll('.feedback-permission-field')[0]
		expect(free.text()).not.toContain('saved selections')
		expect(free.find('input').attributes('disabled')).toBeUndefined()
	})
})
