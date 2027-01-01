import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import NotificationPanel from './NotificationPanel.vue'
import * as api from '../services/galleryApi.ts'

vi.mock('@nextcloud/l10n', () => ({ t: (_app: string, message: string) => message }))
vi.mock('@nextcloud/router', () => ({ generateUrl: (path: string) => path }))
vi.mock('@nextcloud/dialogs', () => ({ showError: vi.fn(), showSuccess: vi.fn() }))
vi.mock('../services/galleryApi.ts', () => ({ deleteNotificationSubscription: vi.fn(), fetchManagers: vi.fn(), fetchNotificationSubscriptions: vi.fn(), saveNotificationSubscription: vi.fn() }))
vi.mock('@nextcloud/vue/components/NcButton', () => ({ default: { template: '<button><slot /></button>' } }))
vi.mock('@nextcloud/vue/components/NcLoadingIcon', () => ({ default: { template: '<i />' } }))
vi.mock('@nextcloud/vue/components/NcCheckboxRadioSwitch', () => ({ default: { template: '<label><slot /></label>' } }))

const subscription = (uid: string, id: number) => ({ id, recipientUid: uid, channels: { email: { enabled: true, frequency: 'daily', locale: 'auto', eventTypes: ['comment.created'] }, nextcloud: { enabled: true, eventTypes: ['comment.created'] } } })

describe('NotificationPanel', () => {
	beforeEach(() => {
		vi.useFakeTimers()
		vi.mocked(api.fetchManagers).mockResolvedValue([{ type: 'user', principalId: 'mara' }, { type: 'user', principalId: 'new' }] as never)
		vi.mocked(api.fetchNotificationSubscriptions).mockResolvedValue([subscription('owner', 1), subscription('mara', 2)] as never)
		vi.mocked(api.saveNotificationSubscription).mockReset().mockImplementation(async (_id, value) => subscription(value.recipientUid, value.recipientUid === 'mara' ? 2 : 1) as never)
	})
	afterEach(() => { vi.useRealTimers() })

	async function panel() {
		const wrapper = mount(NotificationPanel, { props: { gallery: { id: 5, ownerUid: 'owner' } as never } })
		await flushPromises()
		return wrapper
	}

	it('saves changes to an existing subscription without a button', async () => {
		const wrapper = await panel()
		await vi.advanceTimersByTimeAsync(1000)
		expect(api.saveNotificationSubscription).not.toHaveBeenCalled()
		expect(wrapper.text()).toContain('Changes are saved automatically.')
		await wrapper.get('[name="notificationFrequency"]').setValue('immediate')
		await vi.advanceTimersByTimeAsync(600)
		expect(api.saveNotificationSubscription).toHaveBeenCalledOnce()
		expect(api.saveNotificationSubscription).toHaveBeenCalledWith(5, expect.objectContaining({ recipientUid: 'owner', frequency: 'immediate' }))
		expect(wrapper.text()).toContain('Saved')
	})

	it('sends an open change for the person it was made for when the recipient switches', async () => {
		const wrapper = await panel()
		await wrapper.get('[name="notificationFrequency"]').setValue('immediate')
		await wrapper.get('[name="notificationRecipient"]').setValue('mara')
		await vi.advanceTimersByTimeAsync(1000)
		expect(api.saveNotificationSubscription).toHaveBeenCalledOnce()
		expect(vi.mocked(api.saveNotificationSubscription).mock.calls[0][1]).toMatchObject({ recipientUid: 'owner', frequency: 'immediate' })
	})

	it('creates a subscription only after Subscribe', async () => {
		const wrapper = await panel()
		await wrapper.get('[name="notificationRecipient"]').setValue('new')
		await vi.advanceTimersByTimeAsync(1000)
		expect(api.saveNotificationSubscription).not.toHaveBeenCalled()
		await wrapper.findAll('button').find(button => button.text() === 'Subscribe')?.trigger('click')
		expect(api.saveNotificationSubscription).toHaveBeenCalledWith(5, expect.objectContaining({ recipientUid: 'new' }))
	})
})
