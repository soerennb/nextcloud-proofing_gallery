import { t } from '@nextcloud/l10n'
import { contractOutline, downloadOutline, expandOutline, gridOutline, helpCircleOutline, pauseOutline, playOutline } from 'ionicons/icons'
import type { PhotoSwipeOptions } from 'photoswipe'

type MotionPreset = 'off' | 'subtle' | 'expressive'

// The lightbox's "More" menu: only the actions the gallery and the device offer.
export function lightboxActionSheetButtons(state: {
	canDownload: boolean
	canToggleFilmstrip: boolean
	filmstripHidden: boolean
	slideshow: boolean
	canFullscreen: boolean
	fullscreen: boolean
	showShortcuts: boolean
}, actions: { download(): void; toggleFilmstrip(): void; toggleSlideshow(): void; toggleFullscreen(): void; openShortcuts(): void }) {
	return [
		...(state.canDownload ? [{ text: t('proofing_gallery', 'Download'), icon: downloadOutline, handler: actions.download }] : []),
		...(state.canToggleFilmstrip
			? [{
					text: state.filmstripHidden ? t('proofing_gallery', 'Show thumbnails') : t('proofing_gallery', 'Hide thumbnails'),
					icon: gridOutline,
					handler: actions.toggleFilmstrip,
				}]
			: []),
		{
			text: state.slideshow ? t('proofing_gallery', 'Pause') : t('proofing_gallery', 'Slideshow'),
			icon: state.slideshow ? pauseOutline : playOutline,
			handler: actions.toggleSlideshow,
		},
		...(state.canFullscreen
			? [{
					text: state.fullscreen ? t('proofing_gallery', 'Exit full screen') : t('proofing_gallery', 'Full screen'),
					icon: state.fullscreen ? contractOutline : expandOutline,
					handler: actions.toggleFullscreen,
				}]
			: []),
		...(state.showShortcuts ? [{ text: t('proofing_gallery', 'Keyboard shortcuts'), icon: helpCircleOutline, handler: actions.openShortcuts }] : []),
		{ text: t('proofing_gallery', 'Cancel'), role: 'cancel' },
	]
}

// PhotoSwipe runs as a bare stage: the Vue shell owns chrome, keys, focus and gestures.
export function lightboxPhotoSwipeOptions(motion: MotionPreset, padding: PhotoSwipeOptions['paddingFn']): PhotoSwipeOptions {
	const duration = (subtle: number, expressive: number) => motion === 'off' ? 0 : motion === 'subtle' ? subtle : expressive
	return {
		bgOpacity: 1,
		wheelToZoom: false,
		pinchToClose: false,
		closeOnVerticalDrag: true,
		clickToCloseNonZoomable: false,
		imageClickAction: false,
		bgClickAction: false,
		tapAction: false,
		doubleTapAction: false,
		showHideAnimationType: motion === 'off' ? 'none' : 'zoom',
		showAnimationDuration: duration(180, 360),
		hideAnimationDuration: duration(150, 260),
		zoomAnimationDuration: duration(180, 300),
		easing: 'cubic-bezier(.2,.75,.25,1)',
		escKey: false,
		arrowKeys: false,
		trapFocus: false,
		returnFocus: false,
		close: false,
		zoom: false,
		counter: false,
		arrowPrev: false,
		arrowNext: false,
		paddingFn: padding,
	}
}
