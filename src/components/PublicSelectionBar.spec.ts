import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

import PublicSelectionBar from './PublicSelectionBar.vue'

vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, message: string) => message, n: (_app: string, one: string, many: string, count: number) => (count === 1 ? one : many).replace('%n', String(count)) }))
vi.mock('@ionic/vue', () => Object.fromEntries(['IonButton', 'IonButtons', 'IonFooter', 'IonIcon', 'IonToolbar'].map(name => [name, { template: '<div><slot /></div>' }])))

const review = { enabled: false, rules: { minimum: 0, maximum: 0 }, current: null }
function bar(overrides: Record<string, unknown> = {}) {
	return mount(PublicSelectionBar, { props: { selecting: false, selectedCount: 0, canSave: true, canDownload: false, saving: false, review, status: null, ...overrides } as never })
}

describe('PublicSelectionBar', () => {
	it('keeps the main action solid until something was sent', () => {
		const start = bar().find('.selection-bar__primary')
		expect(start.text()).toContain('Choose photos')
		expect(start.attributes('fill')).toBe('solid')
	})
	it('lets the sent message lead and names the further selection in full for screen readers', () => {
		const again = bar({ status: { tone: 'sent', title: 'Sent', text: 'Thank you' } }).find('.selection-bar__primary')
		expect(again.text()).toBe('Send another')
		expect(again.attributes('aria-label')).toBe('Send another selection')
		expect(again.attributes('fill')).toBe('outline')
	})
})
