<script setup lang="ts">
/* eslint-disable vue/no-v-html -- trusted Markdown is compiled with raw HTML disabled at build time */
import { getLanguage } from '@nextcloud/l10n'
import { n, t } from '../l10n.ts'
import { computed, ref } from 'vue'
import { documentation } from 'virtual:proofing-documentation'

type DocumentationLanguage = 'de' | 'en'

const props = withDefaults(defineProps<{ document?: 'user' | 'news' | 'booth' }>(), { document: 'user' })

const storedLanguage = localStorage.getItem('proofing-gallery-documentation-language')
const defaultLanguage: DocumentationLanguage = storedLanguage === 'de' || storedLanguage === 'en'
	? storedLanguage
	: getLanguage().toLowerCase().startsWith('de') ? 'de' : 'en'
const language = ref<DocumentationLanguage>(defaultLanguage)
const content = computed(() => documentation[language.value][props.document])
const query = ref('')
const article = ref<HTMLElement | null>(null)

interface HelpSection { id: string; title: string; html: string; text: string }

/** Splits the guide at its second-level headings, so it can be listed and searched by topic. */
const sections = computed<HelpSection[]>(() => {
	const body = new DOMParser().parseFromString(content.value, 'text/html').body
	const groups: Array<{ id: string; title: string; nodes: Element[] }> = []
	for (const node of [...body.children]) {
		if (node.tagName === 'H1') continue
		if (node.tagName === 'H2' || groups.length === 0) groups.push({ id: node.id, title: node.tagName === 'H2' ? node.textContent?.trim() ?? '' : '', nodes: [] })
		groups.at(-1)!.nodes.push(node)
	}
	return groups.map(group => ({
		id: group.id,
		title: group.title,
		html: group.nodes.map(node => node.outerHTML).join(''),
		text: group.nodes.map(node => node.textContent ?? '').join(' ').toLocaleLowerCase(),
	}))
})
const toc = computed(() => sections.value.filter(section => section.title))
const terms = computed(() => query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean))
const visibleSections = computed(() => terms.value.length ? sections.value.filter(section => terms.value.every(term => section.text.includes(term))) : sections.value)
const visibleHtml = computed(() => visibleSections.value.map(section => section.html).join(''))

// The Studio router owns the URL hash, so in-guide anchors scroll instead of navigating.
function jumpTo(id: string) {
	query.value = ''
	requestAnimationFrame(() => {
		const target = article.value?.querySelector<HTMLElement>(`#${CSS.escape(id)}`)
		target?.scrollIntoView({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
		target?.focus({ preventScroll: true })
	})
}

function onArticleClick(event: MouseEvent) {
	const link = (event.target as Element).closest<HTMLAnchorElement>('a[href^="#"]')
	if (!link) return
	event.preventDefault()
	jumpTo(decodeURIComponent(link.getAttribute('href')!.slice(1)))
}

function selectLanguage(value: DocumentationLanguage) {
	language.value = value
	localStorage.setItem('proofing-gallery-documentation-language', value)
}
</script>

<template>
	<section class="proofing-help" aria-labelledby="proofing-help-title">
		<header class="proofing-help__header">
			<div class="proofing-help__heading">
				<h1 id="proofing-help-title">
					{{ document === 'news' ? t('proofing_gallery', 'What’s new in Proofing Gallery') : document === 'booth' ? t('proofing_gallery', 'Running a photo booth event') : t('proofing_gallery', 'Proofing Gallery help') }}
				</h1>
				<nav class="proofing-help__documents" :aria-label="t('proofing_gallery', 'Help pages')">
					<a href="#help" :aria-current="document === 'user' ? 'page' : undefined">{{ t('proofing_gallery', 'User guide') }}</a>
					<a href="#photo-booth-guide" :aria-current="document === 'booth' ? 'page' : undefined">{{ t('proofing_gallery', 'Photo booth events') }}</a>
					<a href="#whats-new" :aria-current="document === 'news' ? 'page' : undefined">{{ t('proofing_gallery', 'What’s new') }}</a>
				</nav>
			</div>
			<div class="proofing-help__languages" :aria-label="t('proofing_gallery', 'Documentation language')">
				<button type="button" :aria-pressed="language === 'en'" @click="selectLanguage('en')">
					{{ t('proofing_gallery', 'English') }}
				</button>
				<button type="button" :aria-pressed="language === 'de'" @click="selectLanguage('de')">
					{{ t('proofing_gallery', 'German') }}
				</button>
			</div>
		</header>
		<div class="proofing-help__layout">
			<aside class="proofing-help__aside">
				<label class="proofing-help__search">
					<span class="hidden-visually">{{ t('proofing_gallery', 'Search help') }}</span>
					<input v-model="query" type="search" :placeholder="t('proofing_gallery', 'Search help')">
				</label>
				<p v-if="terms.length" class="proofing-help__count" role="status">
					{{ n('proofing_gallery', '{count} topic found', '{count} topics found', visibleSections.length, { count: visibleSections.length }) }}
				</p>
				<nav :aria-label="t('proofing_gallery', 'Help topics')">
					<ol class="proofing-help__toc">
						<li v-for="section in toc" :key="section.id">
							<button type="button" :class="{ dimmed: terms.length && !visibleSections.includes(section) }" @click="jumpTo(section.id)">
								{{ section.title }}
							</button>
						</li>
					</ol>
				</nav>
			</aside>
			<!-- Content is compiled from trusted, repository-owned Markdown with raw HTML disabled. -->
			<article ref="article"
				class="proofing-help__content"
				@click="onArticleClick"
				v-html="visibleHtml" />
		</div>
		<p v-if="terms.length && !visibleSections.length" class="proofing-help__empty">
			{{ t('proofing_gallery', 'No help topic mentions this. Try a shorter word.') }}
		</p>
	</section>
</template>

<style scoped>
.proofing-help {
	box-sizing: border-box;
	width: min(1180px, 100%);
	margin: 0 auto;
	padding: 40px clamp(20px, 5vw, 64px) 90px;
}

.proofing-help__header {
	display: flex;
	align-items: flex-start;
	justify-content: space-between;
	gap: 28px;
	margin-bottom: 38px;
	padding-bottom: 24px;
	border-bottom: 1px solid var(--color-border);
}

.proofing-help__header h1 {
	margin: 0;
	font: var(--studio-type-page);
	letter-spacing: -.02em;
}

.proofing-help__heading { display: grid; gap: 14px; }

.proofing-help__documents { display: flex; flex-wrap: wrap; gap: 4px 18px; }

.proofing-help__documents a { padding-block: 4px; border-bottom: 2px solid transparent; color: var(--studio-muted); font-weight: 600; text-decoration: none; }

.proofing-help__documents a:hover { color: var(--studio-ink); }

.proofing-help__documents a[aria-current="page"] { border-bottom-color: var(--studio-accent); color: var(--studio-ink); }

.proofing-help__documents a:focus-visible { border-radius: 2px; outline: 2px solid var(--studio-accent); outline-offset: 3px; }

.proofing-help__languages {
	display: flex;
	gap: 3px;
	padding: 3px;
	border: 1px solid var(--color-border-maxcontrast);
	border-radius: 9px;
}

.proofing-help__languages button {
	min-height: 36px;
	padding: 0 12px;
	border: 0;
	border-radius: 6px;
	background: transparent;
	color: var(--color-main-text);
	cursor: pointer;
}

.proofing-help__languages button[aria-pressed="true"] {
	background: var(--studio-accent);
	color: var(--studio-accent-ink);
}

.proofing-help__layout { display: grid; grid-template-columns: minmax(200px, 260px) minmax(0, 1fr); gap: 48px; align-items: start; }

.proofing-help__aside { position: sticky; top: 16px; display: grid; gap: 12px; max-height: calc(100dvh - var(--header-height, 50px) - 48px); overflow-y: auto; }

.proofing-help__search input { box-sizing: border-box; width: 100%; min-height: 40px; margin: 0; padding: 0 12px; border: 1px solid var(--studio-line-strong); border-radius: 10px; background: var(--studio-surface); color: var(--studio-ink); font: inherit; }

.proofing-help__count, .proofing-help__empty { margin: 0; color: var(--studio-muted); font-size: 13px; }

.proofing-help__toc { display: grid; gap: 1px; margin: 0; padding: 0; list-style: none; }

.proofing-help__toc button { display: block; width: 100%; min-height: 34px; margin: 0; padding: 6px 10px; border: 0; border-radius: 8px; background: transparent; color: var(--studio-ink); font: inherit; font-size: 14px; text-align: start; cursor: pointer; }

.proofing-help__toc button:hover { background: var(--studio-surface-raised); color: var(--studio-accent); }

.proofing-help__toc button.dimmed { color: var(--studio-muted); opacity: .55; }

.proofing-help__content :deep(h1) { display: none; }

.proofing-help__content :deep(h2:first-child) { margin-top: 0; }

.proofing-help__content :deep(:is(h2, h3)) { scroll-margin-top: 16px; }

/* Focus follows a topic jump for screen readers; the scroll already shows where it went. */
.proofing-help__content :deep(:is(h2, h3):focus) { outline: none; }

.proofing-help__content :deep(ol) { padding-inline-start: 1.6em; list-style: decimal; }

.proofing-help__content :deep(ul) { padding-inline-start: 1.4em; list-style: disc; }

.proofing-help__content :deep(:is(ol, ul) + p) { margin-top: 1.1em; }

.proofing-help__content :deep(h2) { margin: 38px 0 12px; font-size: 23px; }

.proofing-help__content :deep(h3) { margin: 26px 0 10px; font-size: 18px; }

.proofing-help__content :deep(p),
.proofing-help__content :deep(li) { max-width: 68ch; line-height: 1.65; }

.proofing-help__content :deep(li + li) { margin-top: 5px; }

.proofing-help__content :deep(code) { overflow-wrap: anywhere; }

/* Tables such as the glossary scroll on their own instead of widening the page. */
.proofing-help__content :deep(table) { display: block; max-width: 100%; overflow-x: auto; margin: 16px 0 20px; border-collapse: collapse; font-size: 14px; }

.proofing-help__content :deep(:is(th, td)) { padding: 8px 16px 8px 0; border-bottom: 1px solid var(--studio-line); text-align: start; vertical-align: top; line-height: 1.5; }

.proofing-help__content :deep(th) { font-weight: 650; white-space: nowrap; }

.proofing-help__content :deep(td:first-child) { font-weight: 600; white-space: nowrap; }

.proofing-help__content :deep(a:not(.header-anchor)) { color: var(--studio-accent); text-decoration: underline; text-underline-offset: 2px; }

.proofing-help__content :deep(a.header-anchor) { color: inherit; text-decoration: none; }

.proofing-help__content :deep(a.header-anchor:focus-visible) { outline: 2px solid var(--studio-accent); }

@media (max-width: 900px) {
	.proofing-help__layout { grid-template-columns: minmax(0, 1fr); gap: 24px; }
	.proofing-help__aside { position: static; max-height: none; }
	.proofing-help__toc { grid-template-columns: repeat(auto-fill, minmax(min(180px, 100%), 1fr)); }
}

@media (max-width: 600px) {
	.proofing-help { padding: 28px 14px 70px 48px; }
	.proofing-help__header { display: grid; gap: 18px; }
	.proofing-help__languages { width: max-content; }
}
</style>
