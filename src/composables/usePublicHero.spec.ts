import { describe, expect, it } from 'vitest'
import { ref } from 'vue'

import { createDefaultGallerySettings } from '../domain/gallerySettings.ts'
import { usePublicHero } from './usePublicHero.ts'

function cinematic() {
	const settings = createDefaultGallerySettings()
	settings.presentation.openerStyle = 'cinematic'
	settings.presentation.titleMode = 'large'
	return ref(settings)
}

describe('public hero', () => {
	it('fills the first screen with a cinematic cover', () => {
		const hero = usePublicHero({ settings: cinematic(), chosenHeroUrl: ref('/hero.jpg') })
		expect(hero.heroUrl.value).toBe('/hero.jpg')
		expect(hero.overlay.value).toBe(true)
	})

	it('opens a running photo booth on its photos instead of the cover', () => {
		const hero = usePublicHero({ settings: cinematic(), chosenHeroUrl: ref('/hero.jpg'), live: () => true })
		expect(hero.heroUrl.value).toBeNull()
		expect(hero.overlay.value).toBe(false)
	})
})
