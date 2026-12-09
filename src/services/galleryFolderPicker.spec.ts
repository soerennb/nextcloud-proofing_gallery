import { describe, expect, it, vi } from 'vitest'

vi.mock('@nextcloud/dialogs', () => ({ FilePickerClosed: class extends Error {}, FilePickerType: { Choose: 1 }, getFilePickerBuilder: vi.fn() }))

import { galleryRelativePath } from './galleryFolderPicker.ts'

describe('galleryRelativePath', () => {
	it('returns paths relative to the gallery folder', () => {
		expect(galleryRelativePath('/Photos/Client', '/Photos/Client')).toBe('')
		expect(galleryRelativePath('/Photos/Client/', '/Photos/Client/Finals/Edited')).toBe('Finals/Edited')
		expect(galleryRelativePath('/', '/Finals')).toBe('Finals')
	})

	it('rejects folders outside the gallery, including name prefixes', () => {
		expect(galleryRelativePath('/Photos/Client', '/Photos/Client2')).toBeNull()
		expect(galleryRelativePath('/Photos/Client', '/Photos')).toBeNull()
	})
})
