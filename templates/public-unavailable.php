<?php

declare(strict_types=1);

/** @var array{reason: string, title: ?string, studioName: string, accent: string, theme: string, contactHref: ?string, fonts: array{serif: string, serifExt: string, sans: string, sansExt: string}, l: \OCP\IL10N} $_ */
$l10n = $_['l'];
$studio = $_['studioName'];
// The text names the studio when it has one, so the client knows whom to ask.
$copy = match ($_['reason']) {
	'archived' => [$l10n->t('This gallery has been archived'), $studio !== ''
		? $l10n->t('%s has archived this gallery. If you still need your photos, please get in touch with them.', [$studio])
		: $l10n->t('The photographer has archived this gallery. If you still need your photos, please get in touch with them.')],
	// Ended covers an expired link, a closed share and removed photos: the page cannot tell which.
	'ended' => [$l10n->t('This link is no longer available'), $studio !== ''
		? $l10n->t('This gallery link has ended. If you still need your photos, please ask %s for a new link.', [$studio])
		: $l10n->t('This gallery link has ended. If you still need your photos, please ask the photographer for a new link.')],
	'withdrawn' => [$l10n->t('This link is no longer active'), $studio !== ''
		? $l10n->t('%s has paused or withdrawn this link. Ask them for a new link if you still need access.', [$studio])
		: $l10n->t('The photographer has paused or withdrawn this link. Ask them for a new link if you still need access.')],
	default => [$l10n->t('This gallery is not available right now'), $studio !== ''
		? $l10n->t('The photos cannot be shown at the moment. Please try again later or contact %s.', [$studio])
		: $l10n->t('The photos cannot be shown at the moment. Please try again later or contact the photographer.')],
};
$e = static fn (string $value): string => htmlspecialchars($value, ENT_QUOTES);
?>
<style>
	@font-face { font-family: "Newsreader Variable"; font-style: normal; font-display: swap; font-weight: 200 800; src: url("<?= $e($_['fonts']['serif']) ?>") format("woff2-variations"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD; }
	@font-face { font-family: "Newsreader Variable"; font-style: normal; font-display: swap; font-weight: 200 800; src: url("<?= $e($_['fonts']['serifExt']) ?>") format("woff2-variations"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C0, U+2C60-2C7F, U+A720-A7FF; }
	@font-face { font-family: "Geist Variable"; font-style: normal; font-display: swap; font-weight: 100 900; src: url("<?= $e($_['fonts']['sans']) ?>") format("woff2-variations"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2212, U+FEFF, U+FFFD; }
	@font-face { font-family: "Geist Variable"; font-style: normal; font-display: swap; font-weight: 100 900; src: url("<?= $e($_['fonts']['sansExt']) ?>") format("woff2-variations"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C0, U+2C60-2C7F, U+A720-A7FF; }
	html, body#body-public { background: #f7f5f1 !important; }
	body#body-public #content { margin: 0; border-radius: 0; background: none; }
	.proofing-unavailable { --accent: <?= $e($_['accent']) ?>; --bg: #f7f5f1; --text: #1c1a17; --muted: #67625a; display: grid; flex: 1 1 auto; width: 100%; min-height: 100vh; place-items: center; margin: 0; padding: 32px 20px; box-sizing: border-box; background: var(--bg); color: var(--text); font-family: "Geist Variable", system-ui, sans-serif; }
	.proofing-unavailable--dark { --bg: #0b0b0c; --text: #f5f5f7; --muted: #b0b0b5; }
	html:has(.proofing-unavailable--dark), html:has(.proofing-unavailable--dark) body#body-public { background: #0b0b0c !important; }
	@media (prefers-color-scheme: dark) {
		.proofing-unavailable--auto { --bg: #0b0b0c; --text: #f5f5f7; --muted: #b0b0b5; }
		html:has(.proofing-unavailable--auto), html:has(.proofing-unavailable--auto) body#body-public { background: #0b0b0c !important; }
	}
	.proofing-unavailable__card { max-width: 34rem; text-align: center; }
	.proofing-unavailable__studio { margin: 0 0 40px; color: var(--muted); font: 600 12px/1.4 "Geist Variable", system-ui, sans-serif; letter-spacing: .14em; text-transform: uppercase; }
	.proofing-unavailable__rule { width: 48px; height: 2px; margin: 0 auto 28px; border: 0; background: var(--accent); }
	.proofing-unavailable__title { margin: 0 0 6px; color: var(--muted); font: italic 400 18px/1.4 "Newsreader Variable", Georgia, serif; }
	.proofing-unavailable h1 { margin: 0 0 16px; font-family: "Newsreader Variable", Georgia, serif; font-size: clamp(28px, 6vw, 40px); font-weight: 400; line-height: 1.15; letter-spacing: -.01em; text-wrap: balance; }
	.proofing-unavailable p.proofing-unavailable__text { margin: 0 auto; max-width: 30rem; color: var(--muted); font: 400 16px/1.6 "Geist Variable", system-ui, sans-serif; text-wrap: pretty; }
	.proofing-unavailable__contact { display: inline-flex; align-items: center; min-height: 44px; margin-top: 24px; padding: 0 20px; border: 1px solid var(--accent); border-radius: 999px; color: var(--text); font: 600 15px/1.2 "Geist Variable", system-ui, sans-serif; text-decoration: none; overflow-wrap: anywhere; }
	.proofing-unavailable__contact:hover { background: color-mix(in srgb, var(--accent) 12%, transparent); }
	.proofing-unavailable__contact:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }
</style>
<main class="proofing-unavailable proofing-unavailable--<?= $e($_['theme']) ?>" data-reason="<?= $e($_['reason']) ?>">
	<div class="proofing-unavailable__card">
		<?php if ($_['studioName'] !== '') { ?><p class="proofing-unavailable__studio"><?= $e($_['studioName']) ?></p><?php } ?>
		<hr class="proofing-unavailable__rule">
		<?php if ($_['title'] !== null) { ?><p class="proofing-unavailable__title"><?= $e($_['title']) ?></p><?php } ?>
		<h1><?= $e($copy[0]) ?></h1>
		<p class="proofing-unavailable__text"><?= $e($copy[1]) ?></p>
		<?php if ($_['contactHref'] !== null) { ?><a class="proofing-unavailable__contact" href="<?= $e($_['contactHref']) ?>"><?= $e($studio !== '' ? $l10n->t('Contact %s', [$studio]) : $l10n->t('Contact the photographer')) ?></a><?php } ?>
	</div>
</main>
