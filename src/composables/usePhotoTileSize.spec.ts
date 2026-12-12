import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { usePhotoTileSize } from './usePhotoTileSize.ts'

function setup() {
	let state!: ReturnType<typeof usePhotoTileSize>
	mount(defineComponent({ setup() { state = usePhotoTileSize(); return () => null } }))
	return state
}

describe('usePhotoTileSize', () => {
	afterEach(() => localStorage.clear())

	it('starts at the middle size and keeps the photographer\'s choice', async () => {
		const first = setup()
		expect(first.size.value).toBe(1)
		first.size.value = 0
		await nextTick()
		expect(localStorage.getItem('proofing_gallery.photoTileSize')).toBe('0')
		expect(setup().size.value).toBe(0)
	})

	it('gives phones two or three columns and desktops wider tiles', () => {
		const state = setup()
		window.innerWidth = 390
		window.dispatchEvent(new Event('resize'))
		state.size.value = 0
		expect(state.minItemWidth.value).toBe(100)
		state.size.value = 1
		expect(state.minItemWidth.value).toBe(150)
		window.innerWidth = 1440
		window.dispatchEvent(new Event('resize'))
		expect(state.minItemWidth.value).toBe(200)
	})
})
