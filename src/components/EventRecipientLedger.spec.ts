import { flushPromises, mount, shallowMount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'

const eventApi = vi.hoisted(() => ({
	fetchEventRecipients: vi.fn().mockResolvedValue({ items: [], nextCursor: null, total: 0 }),
	fetchLatestEventRecipientLinks: vi.fn().mockResolvedValue([]),
}))

vi.mock('@nextcloud/dialogs', () => ({ showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('@nextcloud/vue/components/NcButton', () => ({ default: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' } }))
vi.mock('@nextcloud/vue/components/NcLoadingIcon', () => ({ default: { template: '<span />' } }))
vi.mock('../services/eventApi.ts', () => ({
	bulkEventRecipients: vi.fn(),
	editEventRecipient: vi.fn(),
	fetchEventRecipients: eventApi.fetchEventRecipients,
	fetchLatestEventRecipientLinks: eventApi.fetchLatestEventRecipientLinks,
	operateEventRecipient: vi.fn(),
}))

import { createDefaultGallerySettings } from '../domain/gallerySettings.ts'
import type { EventFolderPreview, EventSetupRecipient } from '../services/eventApi.ts'
import type { Gallery } from '../types.ts'
import EventRecipientLedger from './EventRecipientLedger.vue'

const folders: EventFolderPreview[] = Array.from({ length: 1000 }, (_, index) => ({
	id: index + 1,
	parentId: null,
	parentPath: '',
	depth: 0,
	path: `Client ${index + 1}`,
	name: `Client ${index + 1}`,
	directMediaCount: 1,
	totalMediaCount: 1,
	mediaCount: 1,
	suggestion: 'private',
}))
const recipients: EventSetupRecipient[] = folders.map(folder => ({
	key: `recipient${folder.id}`,
	folderId: folder.id,
	groupFolderIds: [],
	name: folder.name,
	email: '',
	locale: null,
	pin: '',
}))
const gallery = {
	id: 7,
	title: 'Large event',
	settings: createDefaultGallerySettings(),
} as Gallery

describe('EventRecipientLedger', () => {
	it('shows an unknown link state until the server confirms the result', async () => {
		let reject!: (reason: Error) => void
		eventApi.fetchLatestEventRecipientLinks.mockImplementationOnce(() => new Promise((_resolve, fail) => { reject = fail }))
		const wrapper = mount(EventRecipientLedger, {
			props: {
				gallery,
				folders: folders.slice(0, 1),
				privateFolders: folders.slice(0, 1),
				groupFolders: [],
				sharedFolders: [],
				delivery: { pinMode: 'none', expiresAt: '', releaseMode: 'draft', releaseAt: '', sendInvitations: false },
				saving: false,
				recipients: recipients.slice(0, 1),
			},
		})
		expect(wrapper.find('.recipient-status').text()).toContain('Checking link status')
		reject(new Error('Recipient link request failed'))
		await flushPromises()
		expect(wrapper.find('.recipient-status').text()).toContain('Link status unknown')
		const retry = wrapper.findAll('button').find(button => button.text() === 'Try again')!
		await retry.trigger('click')
		await flushPromises()
		expect(wrapper.find('.recipient-status').text()).toContain('Not released')
		wrapper.unmount()
	})

	it('paginates large recipient collections without duplicating operations', async () => {
		eventApi.fetchLatestEventRecipientLinks.mockClear()
		const wrapper = shallowMount(EventRecipientLedger, {
			props: {
				gallery,
				folders,
				privateFolders: folders,
				groupFolders: [],
				sharedFolders: [],
				delivery: { pinMode: 'none', expiresAt: '', releaseMode: 'draft', releaseAt: '', sendInvitations: false },
				saving: false,
				recipients,
			},
		})
		await flushPromises()
		expect(wrapper.findAll('.recipient-row')).toHaveLength(50)
		expect(wrapper.text()).toContain('Page 1 of 20')
		expect(eventApi.fetchLatestEventRecipientLinks).toHaveBeenCalledTimes(1)
		wrapper.unmount()
	})
})
