import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import GalleryCompletionCard from './GalleryCompletionCard.vue'
import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { Gallery } from '../types.ts'

vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, text: string) => text, n: (_app: string, _one: string, other: string) => other }))
vi.mock('@nextcloud/vue/components/NcButton', () => ({ default: { emits: ['click'], template: '<button type="button" @click="$emit(\'click\')"><slot /></button>' } }))

const settings = { lifecycle: { enabled: false, trigger: 'after_completion' } } as unknown as GallerySettings

function card(gallery: Partial<Gallery>) {
	return mount(GalleryCompletionCard, {
		props: {
			gallery: { status: 'published', workflowState: 'live', source: { state: 'available' }, permissions: { canEdit: true }, ...gallery } as unknown as Gallery,
			settings,
		},
	})
}

describe('gallery completion card', () => {
	it('offers completion only once a gallery is published and its folder is there', () => {
		expect(card({}).text()).toContain('Mark gallery as complete')
		expect(card({ status: 'draft' }).find('.workflow-completion').exists()).toBe(false)
		expect(card({ source: { state: 'missing' } } as Partial<Gallery>).find('.workflow-completion').exists()).toBe(false)
		expect(card({ status: 'draft', workflowState: 'completed' }).text()).toContain('Gallery marked as complete.')
	})
})
