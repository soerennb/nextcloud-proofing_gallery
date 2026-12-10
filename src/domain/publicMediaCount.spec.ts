import { describe, expect, it, vi } from 'vitest'
import { publicMediaCountLabel } from './publicMediaCount.ts'
vi.mock('@nextcloud/l10n', () => ({ n: (_app: string, one: string, many: string, count: number) => (count === 1 ? one : many).replace('%n', String(count)) }))

const image = { mimeType: 'image/jpeg', folder: false }
const video = { mimeType: 'video/mp4', folder: false }

describe('public media count label', () => {
	it('counts videos apart from photos once the gallery is fully loaded', () => {
		expect(publicMediaCountLabel(3, [image, image, image])).toBe('3 photos')
		expect(publicMediaCountLabel(3, [image, image, video])).toBe('2 photos · 1 video')
		expect(publicMediaCountLabel(1, [video])).toBe('1 video')
		expect(publicMediaCountLabel(40, [image, video])).toBe('40 items')
	})
})
