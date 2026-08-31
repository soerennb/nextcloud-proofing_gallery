/**
 * Bootstraps the real public gallery application inside the admin design
 * preview iframe. The gallery state is synthetic: media resolves to owner
 * preview endpoints, collaboration is forced off, and the iframe stays
 * static (interactions are blocked, scrolling remains possible). The owner
 * design workspace pushes setting updates via postMessage.
 */
import { IonicVue } from '@ionic/vue'
import '@ionic/vue/css/core.css'
import '@ionic/vue/css/normalize.css'
import '@ionic/vue/css/structure.css'
import '@ionic/vue/css/typography.css'
import '@ionic/vue/css/palettes/dark.system.css'
import '@ionic/vue/css/palettes/dark.class.css'
import '@fontsource-variable/geist/wght.css'
import '@fontsource-variable/manrope/wght.css'
import '@fontsource-variable/newsreader/wght.css'
import './public-shell.css'

import { generateUrl } from '@nextcloud/router'
import { createApp, reactive } from 'vue'

import PublicApp from './PublicApp.vue'
import type { GallerySettings } from './domain/gallerySettings.ts'
import type { MediaItem, PublicGallery } from './publicTypes.ts'
import { ownerPreviewUrl } from './services/galleryApi.ts'

const PREVIEW_TOKEN = 'design-preview'
const PREVIEW_READY_MESSAGE = 'proofing-gallery:preview-ready'
const PREVIEW_UPDATE_MESSAGE = 'proofing-gallery:preview'

interface PreviewBootstrap {
	galleryId: number
	title: string
	settings: GallerySettings
	items: MediaItem[]
}

type PreviewUpdate = PreviewBootstrap & { type: string }

function previewSettings(settings: GallerySettings): GallerySettings {
	return { ...settings, mode: 'presentation' }
}

function toGallery(bootstrap: PreviewBootstrap): PublicGallery {
	const settings = previewSettings(bootstrap.settings)
	const items = bootstrap.items.filter(item => !item.folder)
	return {
		id: bootstrap.galleryId,
		title: bootstrap.title,
		token: PREVIEW_TOKEN,
		settings,
		initialPage: {
			gallery: { id: bootstrap.galleryId, title: bootstrap.title, settings },
			items,
			total: items.length,
			limit: Math.max(items.length, 1),
			offset: 0,
			page: 1,
			pageSize: Math.max(items.length, 1),
			pageCount: 1,
			focusIndex: null,
			previousCursor: null,
			nextCursor: null,
			path: '',
			groups: {},
			indexState: { indexed: items.length, limit: 100000, limitReached: false, complete: true, state: 'ready' },
			scope: { startPath: '', viewMode: 'folder', groupDepth: 0 },
		},
	}
}

/**
 * Maps public endpoint paths onto owner endpoints so the preview renders the
 * same imagery the guest gallery would receive.
 *
 * @param gallery Preview gallery state, read for gallery id and asset file ids.
 * @param path Public endpoint path relative to the share root.
 */
function previewEndpoint(gallery: PublicGallery, path: string): string {
	if (path.startsWith('media/')) {
		const [resourcePart, queryString] = path.slice('media/'.length).split('?')
		const fileId = Number(resourcePart?.replace(/\/preview$/, ''))
		const query = new URLSearchParams(queryString ?? '')
		if (!Number.isFinite(fileId) || fileId <= 0) return ''
		return ownerPreviewUrl(
			gallery.id,
			fileId,
			Number(query.get('x') ?? 900),
			Number(query.get('y') ?? 900),
			query.get('mode') === 'fit' ? 'fit' : 'cover',
		)
	}
	if (path === 'asset/hero' && gallery.settings.presentation.heroFileId) {
		return ownerPreviewUrl(gallery.id, gallery.settings.presentation.heroFileId, 1200, 800, 'cover')
	}
	if (path === 'asset/logo') {
		if (gallery.settings.presentation.logoFileId) return ownerPreviewUrl(gallery.id, gallery.settings.presentation.logoFileId, 240, 120, 'fit')
		if (gallery.settings.presentation.instanceLogoAssetId) return generateUrl(`/apps/proofing_gallery/media/${gallery.id}/asset/logo`)
	}
	return ''
}

function applyUpdate(gallery: PublicGallery, update: PreviewUpdate) {
	gallery.title = update.title
	Object.assign(gallery.settings, previewSettings(update.settings))
	if (!gallery.initialPage) return
	const items = update.items.filter(item => !item.folder)
	gallery.initialPage.items = items
	gallery.initialPage.total = items.length
	gallery.initialPage.gallery.settings = gallery.settings
	gallery.initialPage.gallery.title = update.title
}

const root = document.querySelector<HTMLElement>('#proofing-gallery-preview')
if (root) {
	const rootElement = root
	let mounted = false
	let gallery: PublicGallery | null = null

	function mount(bootstrap: PreviewBootstrap) {
		// The bare Nextcloud base layout ships global page CSS; pin the Ionic
		// shell to the iframe viewport so it cannot be pushed around.
		rootElement.style.cssText = 'position: fixed; inset: 0; width: 100%; height: 100%;'
		gallery = reactive(toGallery(bootstrap))
		const app = createApp(PublicApp, {
			gallery,
			endpointResolver: (path: string) => previewEndpoint(gallery!, path),
		})
		app.use(IonicVue)
		app.mount(rootElement)
		document.title = gallery.title
	}

	window.parent.postMessage({ type: PREVIEW_READY_MESSAGE }, window.location.origin)
	window.addEventListener('message', event => {
		if (event.source !== window.parent) return
		const update = event.data as PreviewUpdate | undefined
		if (!update || update.type !== PREVIEW_UPDATE_MESSAGE) return
		const bootstrap: PreviewBootstrap = { galleryId: update.galleryId, title: update.title, settings: update.settings, items: update.items }
		if (mounted && gallery) applyUpdate(gallery, update)
		else mount(bootstrap)
		mounted = true
	})

	// Keep the design preview static: clicking controls, focusing inputs and
	// submitting forms is blocked while wheel and keyboard scrolling still work.
	for (const type of ['click', 'submit', 'pointerdown'] as const) {
		document.addEventListener(type, event => {
			if (type === 'pointerdown' && !(event.target instanceof Element && event.target.closest('input, textarea, select'))) return
			event.preventDefault()
			event.stopPropagation()
		}, true)
	}
}
