<script setup lang="ts">
import { IonNote, IonTitle, IonToolbar } from '@ionic/vue'
import { n, t } from '../l10n.ts'
import { computed } from 'vue'

import type { GallerySettings } from '../domain/gallerySettings.ts'
import type { PublicGalleryStatus } from '../domain/publicGalleryStatus.ts'
import { galleryTitleMode } from '../domain/galleryTitlePresentation.ts'

const props = defineProps<{
	title: string
	total: number
	settings: GallerySettings
	heroUrl?: string | null
	totalLabel?: string
	/** Photo booth galleries receive new photos while the page is open. */
	live?: boolean
	/** Fill the first screen with the hero and set the title on the photograph. */
	overlay?: boolean
	heroFocus?: { x: number; y: number }
	/** A finished delivery leads the page; deadlines and thanks live in the selection bar. */
	status?: PublicGalleryStatus | null
}>()
const emit = defineEmits<{ continue: []; download: [] }>()
// Long titles step down a size so the cover keeps more of the photograph than the title.
const longTitle = computed(() => props.title.length > 28)
const titleMode = computed(() => galleryTitleMode(props.settings.presentation))
const countLabel = computed(() => props.totalLabel ?? n('proofing_gallery', '%n photo', '%n photos', props.total))
const showCount = computed(() => props.settings.presentation.showMediaCount && props.total > 0)
const deliveryStatus = computed(() => props.status?.tone === 'delivery' || props.status?.tone === 'complete' ? props.status : null)
const heroShown = computed(() => props.overlay && !!props.heroUrl)
const focus = computed(() => props.heroFocus ?? { x: props.settings.presentation.heroFocusX, y: props.settings.presentation.heroFocusY })
</script>

<template>
	<div class="gallery-opener"
		:class="[
			`gallery-opener--${settings.presentation.openerStyle}`,
			`gallery-opener--align-${settings.presentation.titleAlignment}`,
		]">
		<section v-if="overlay && heroUrl" class="gallery-hero">
			<img class="gallery-hero__image"
				:src="heroUrl"
				alt=""
				fetchpriority="high"
				:style="{ objectPosition: `${focus.x}% ${focus.y}%` }">
			<div class="gallery-hero__copy">
				<p v-if="settings.presentation.instanceStudioName" class="gallery-hero__kicker">
					{{ settings.presentation.instanceStudioName }}
				</p>
				<h1 class="gallery-hero__title"
					:class="[`gallery-opener__title--${settings.presentation.fontPreset}`, `gallery-hero__title--${settings.presentation.titleSize}`, { 'gallery-hero__title--long': longTitle }]">
					{{ title }}
				</h1>
				<p v-if="showCount" class="gallery-hero__count">
					<span v-if="live" class="gallery-opener__live">{{ t('proofing_gallery', 'Live') }}</span>
					<span>{{ countLabel }}</span>
				</p>
				<!-- A finished gallery says so on the cover itself, so the download is in the first view. -->
				<div v-if="deliveryStatus" class="gallery-hero__delivery">
					<p class="gallery-hero__status">
						{{ deliveryStatus.title }}
					</p>
					<button v-if="deliveryStatus.tone === 'delivery'"
						type="button"
						class="gallery-delivery__download gallery-hero__download"
						@click="emit('download')">
						<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" /></svg>
						{{ t('proofing_gallery', 'Download all photos') }}
					</button>
				</div>
			</div>
			<button type="button"
				class="gallery-hero__cue"
				:aria-label="t('proofing_gallery', 'View photos')"
				@click="emit('continue')">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
			</button>
		</section>
		<template v-else>
			<IonToolbar v-if="titleMode === 'large'" class="gallery-opener__title-toolbar">
				<IonTitle size="large"
					class="gallery-opener__large-title"
					:class="[
						`gallery-opener__title--${settings.presentation.fontPreset}`,
						`gallery-opener__title--${settings.presentation.titleSize}`,
					]">
					<h1>{{ title }}</h1>
				</IonTitle>
			</IonToolbar>
			<img v-if="heroUrl && settings.presentation.openerStyle !== 'minimal'"
				class="gallery-opener__cover"
				:class="`gallery-opener__cover--${settings.presentation.openerStyle}`"
				:src="heroUrl"
				alt=""
				:style="{ objectPosition: `${focus.x}% ${focus.y}%` }">
		</template>
		<div v-if="(!overlay && showCount) || settings.presentation.welcomeMessage" class="gallery-opener__meta ion-padding-horizontal">
			<IonNote v-if="!overlay && showCount">
				<span v-if="live" class="gallery-opener__live">{{ t('proofing_gallery', 'Live') }}</span>
				<span>{{ countLabel }}</span>
			</IonNote>
			<p v-if="settings.presentation.welcomeMessage">
				{{ settings.presentation.welcomeMessage }}
			</p>
		</div>
		<!-- With a hero the cover already carries the message and its download; the card would repeat both. -->
		<section v-if="deliveryStatus && !heroShown" class="gallery-delivery" aria-labelledby="gallery-delivery-title">
			<div>
				<h2 id="gallery-delivery-title">
					{{ deliveryStatus.title }}
				</h2>
				<p>{{ deliveryStatus.text }}</p>
			</div>
			<button v-if="deliveryStatus.tone === 'delivery'"
				type="button"
				class="gallery-delivery__download"
				@click="emit('download')">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 19h14" /></svg>
				{{ t('proofing_gallery', 'Download all photos') }}
			</button>
		</section>
	</div>
</template>

<style scoped>
.gallery-opener { background: var(--ion-background-color); }

.gallery-opener__title-toolbar { --background: var(--ion-background-color); --border-width: 0; --min-height: auto; --padding-start: 0; --padding-end: 0; }

.gallery-opener__large-title { position: relative; width: 100%; margin: 0; padding: 18px 16px 8px; color: var(--ion-text-color); font-size: clamp(30px, 6vw, 40px); font-weight: 700; letter-spacing: -.035em; line-height: 1.08; text-align: start; }

.gallery-opener__large-title h1 { margin: 0; color: inherit; font: inherit; letter-spacing: inherit; line-height: inherit; white-space: normal; overflow-wrap: anywhere; text-wrap: balance; }

.gallery-opener__title--large { font-size: clamp(38px, 8vw, 58px); }

.gallery-opener--align-center .gallery-opener__large-title,
.gallery-opener--align-center .gallery-opener__meta { text-align: center; }

.gallery-opener--align-center .gallery-opener__meta p { margin-inline: auto; }

.gallery-opener__cover { display: block; width: 100%; object-fit: cover; }

.gallery-opener__cover--compact { height: clamp(140px, 24vw, 260px); }

.gallery-opener__cover--cinematic { height: clamp(240px, 42vw, 520px); }

.gallery-opener__meta { display: grid; gap: 6px; padding-block: 10px 14px; }

/* Ionic's note step colour is unset in the dark palette and fell to #666 on black. */
.gallery-opener__meta ion-note { --color: var(--gallery-muted, var(--ion-color-medium)); }

/* Live is a status, not a footnote: a pill with a pulsing dot that reads at a glance. */
.gallery-opener__live { display: inline-flex; align-items: center; gap: 6px; margin-inline-end: 10px; padding: 3px 10px; border: 1px solid color-mix(in srgb, #d93025 45%, transparent); border-radius: 999px; background: color-mix(in srgb, #d93025 10%, transparent); color: var(--gallery-text, var(--ion-text-color)); font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }

.gallery-opener__live::before { width: 7px; height: 7px; border-radius: 50%; background: #d93025; content: ''; animation: gallery-live-pulse 2s ease-in-out infinite; }
@keyframes gallery-live-pulse { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) { .gallery-opener__live::before { animation: none; } }

.gallery-opener__meta p { max-width: 70ch; margin: 0; color: var(--ion-text-color); font-size: 15px; line-height: 1.45; white-space: pre-line; }

/* Delivery: the finished gallery leads with one large download. */
.gallery-delivery { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 14px 24px; margin: 4px 16px 18px; padding: 20px 22px; border-radius: 18px; background: var(--gallery-surface, var(--ion-item-background)); box-shadow: 0 1px 0 var(--gallery-border, var(--ion-border-color)) inset, 0 0 0 1px var(--gallery-border, var(--ion-border-color)); color: var(--ion-text-color); }

.gallery-delivery h2 { margin: 0 0 4px; font-family: "Newsreader Variable", Georgia, serif; font-size: clamp(24px, 3vw, 32px); font-weight: 400; letter-spacing: -.02em; line-height: 1.1; text-wrap: balance; }

.gallery-delivery p { margin: 0; color: var(--gallery-muted, var(--ion-color-medium)); font-size: 15px; text-wrap: pretty; }

.gallery-delivery__download { display: inline-flex; align-items: center; gap: 10px; min-height: 52px; margin: 0; padding: 0 26px; border: 0; border-radius: 999px; background: var(--gallery-accent); color: var(--proofing-public-accent-contrast, #fff); cursor: pointer; font: inherit; font-size: 16px; font-weight: 700; }

.gallery-delivery__download svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 2; }

.gallery-delivery__download:focus-visible { outline: 3px solid var(--gallery-accent-readable, currentColor); outline-offset: 3px; }

@media (max-width: 520px) {
	.gallery-delivery { padding: 18px; }
	.gallery-delivery__download { width: 100%; justify-content: center; }
}

.gallery-opener__title--modern { font-family: "Geist Variable", sans-serif; }

.gallery-opener__title--editorial { font-family: "Newsreader Variable", Georgia, serif; }

.gallery-opener__title--system { font-family: system-ui, sans-serif; }

/* Cinematic cover: the first screen belongs to the photograph; the title sits on it like a printed album cover. */
.gallery-hero { position: relative; display: grid; height: calc(100svh - var(--offset-bottom, 0px)); margin-top: calc(var(--offset-top, 0px) * -1); min-height: 460px; overflow: hidden; background: #111; color: #fff; }

.gallery-hero::after { position: absolute; inset: 0; background: linear-gradient(to bottom, rgb(0 0 0 / 38%) 0, transparent 20%, transparent 46%, rgb(0 0 0 / 64%) 100%); content: ''; pointer-events: none; }

.gallery-hero__image { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }

.gallery-hero__copy { position: relative; z-index: 1; display: grid; align-self: end; gap: 10px; max-width: 64rem; padding: 0 22px 84px; }

.gallery-opener--align-center .gallery-hero__copy { justify-self: center; text-align: center; }

.gallery-hero__kicker { margin: 0; font: 600 12px/1.4 "Geist Variable", sans-serif; letter-spacing: .16em; opacity: .88; text-transform: uppercase; }

.gallery-hero__title { margin: 0; font-size: clamp(40px, 10vw, 64px); font-weight: 600; letter-spacing: -.025em; line-height: 1.02; text-shadow: 0 1px 28px rgb(0 0 0 / 28%); text-wrap: balance; overflow-wrap: anywhere; }

.gallery-hero__title.gallery-opener__title--editorial { font-weight: 400; letter-spacing: -.015em; }

.gallery-hero__title--large { font-size: clamp(46px, 12vw, 80px); }

.gallery-hero__title--long { font-size: clamp(34px, 8.4vw, 52px); }

.gallery-hero__count { display: flex; align-items: center; margin: 0; font: 500 14px/1.4 "Geist Variable", sans-serif; opacity: .9; }

.gallery-hero .gallery-opener__live { color: #fff; }

.gallery-hero__delivery { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 18px; margin-top: 8px; }

.gallery-opener--align-center .gallery-hero__delivery { justify-content: center; }

.gallery-hero__status { margin: 0; font: 600 16px/1.35 "Geist Variable", sans-serif; text-shadow: 0 1px 18px rgb(0 0 0 / 40%); }

.gallery-hero__download { box-shadow: 0 6px 24px rgb(0 0 0 / 28%); }

.gallery-hero__cue { position: absolute; bottom: 20px; inset-inline-start: 50%; z-index: 1; display: grid; width: 44px; height: 44px; padding: 0; place-items: center; border: 1px solid rgb(255 255 255 / 55%); border-radius: 50%; background: rgb(0 0 0 / 18%); color: #fff; cursor: pointer; transform: translateX(-50%); animation: gallery-hero-cue 2.6s ease-in-out infinite; }

.gallery-hero__cue svg { width: 22px; height: 22px; fill: none; stroke: currentcolor; stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8; }

.gallery-hero__cue:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
@keyframes gallery-hero-cue { 50% { transform: translate(-50%, 5px); } }
@media (prefers-reduced-motion: reduce) { .gallery-hero__cue { animation: none; } }

@media (min-width: 768px) {
	.gallery-hero { height: calc(78vh - var(--offset-bottom, 0px)); min-height: 520px; max-height: 960px; }

	.gallery-hero__copy { padding: 0 48px 96px; }

	.gallery-hero__title { font-size: clamp(56px, 6.4vw, 96px); }

	.gallery-hero__title--large { font-size: clamp(64px, 8vw, 120px); }

	.gallery-hero__title--long { max-width: 16em; font-size: clamp(44px, 4.4vw, 68px); }

	.gallery-opener__large-title { padding: 28px 24px 10px; }

	.gallery-opener__meta { padding-inline: 24px; }
}
</style>
