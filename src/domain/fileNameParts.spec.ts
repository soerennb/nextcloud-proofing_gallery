import { describe, expect, it } from 'vitest'
import { fileNameParts } from './fileNameParts.ts'

describe('file name parts', () => {
	it('keeps the extension apart from the shortenable stem', () => {
		expect(fileNameParts('wedding-2026-06-14-ceremony.jpeg')).toEqual(['wedding-2026-06-14-ceremony', '.jpeg'])
		expect(fileNameParts('archive.tar.gz')).toEqual(['archive.tar', '.gz'])
	})
	it('leaves names without a short extension whole', () => {
		expect(fileNameParts('README')).toEqual(['README', ''])
		expect(fileNameParts('.hidden')).toEqual(['.hidden', ''])
		expect(fileNameParts('Folder.with.a.long-suffix')).toEqual(['Folder.with.a.long-suffix', ''])
	})
})
