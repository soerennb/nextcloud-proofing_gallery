<?php

declare(strict_types=1);

/** @var array{title: string, studio: string, theme: string, accent: string, language: string, labels: \OCP\IL10N, fonts: array{serif: string, serifExt: string, sans: string, sansExt: string}, failed: bool, requesttoken: string} $_ */
$l10n = $_['labels'];
$e = static fn (string $text): string => htmlspecialchars($text, ENT_QUOTES);
?>
<style>
	<?php include __DIR__ . '/part.fonts.php'; ?>
	html, body#body-public { background: #f7f5f1 !important; }
	body#body-public #content { margin: 0; border-radius: 0; width: 100%; height: 100dvh; max-height: none; overflow: auto; }
	.proofing-access {
		--accent: <?= $e($_['accent']) ?>; --paper: #f7f5f1; --ink: #211e1a; --muted: #645e56; --error: #a42620;
		position: fixed; inset: 0; overflow: auto; display: grid; grid-template-columns: minmax(0, 1fr); place-items: center; width: 100%; min-height: 100dvh; padding: 32px 22px;
		background: var(--paper); color: var(--ink); box-sizing: border-box; font: 16px/1.5 "Geist Variable", system-ui, sans-serif;
	}
	.proofing-access--dark { --paper: #141416; --ink: #f8f6f1; --muted: #c1bdb6; --error: #ffaba2; }
	@media (prefers-color-scheme: dark) {
		.proofing-access--auto { --paper: #141416; --ink: #f8f6f1; --muted: #c1bdb6; --error: #ffaba2; }
	}
	.proofing-access form { width: min(100%, 24rem); min-width: 0; text-align: center; overflow-wrap: anywhere; }
	.proofing-access small { font-size: 13px; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); }
	.proofing-access h1 { margin: 16px 0 32px; font: 400 clamp(32px, 6vw, 48px)/1.12 "Newsreader Variable", Georgia, serif; letter-spacing: -.01em; text-wrap: balance; }
	.proofing-access h1::after { display: block; content: ""; margin: 24px auto; width: 48px; height: 3px; background: var(--accent); }
	.proofing-access label { display: block; text-align: start; font-weight: 600; }
	.proofing-access form input[type=password], .proofing-access form button {
		display: block; margin: 8px 0 0; width: 100%; min-height: 48px; padding: 10px 14px; box-sizing: border-box;
		border: 1px solid var(--muted); border-radius: 10px; background: transparent; color: var(--ink); font: inherit;
	}
	.proofing-access form button[type=submit] { margin-top: 20px; background: var(--ink); color: var(--paper); font-weight: 600; cursor: pointer; }
	.proofing-access form :focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
	.proofing-access [role=alert] { margin: 12px 0; color: var(--error); text-align: start; }
</style>
<section aria-labelledby="access-title" class="proofing-access proofing-access--<?= $e($_['theme']) ?>" lang="<?= $e($_['language']) ?>">
	<form method="post">
		<?php if ($_['studio'] !== ''): ?><small><?= $e($_['studio']) ?></small><?php endif; ?>
		<h1 id="access-title"><?= $e($_['title']) ?></h1>
		<input type="hidden" name="requesttoken" value="<?= $e($_['requesttoken']) ?>">
		<label for="gallery-password"><?= $e($l10n->t('PIN or password')) ?></label>
		<input id="gallery-password" type="password" name="password" autocomplete="current-password" required
			<?php if ($_['failed']): ?>aria-invalid="true" aria-describedby="access-error"<?php endif; ?>>
		<?php if ($_['failed']): ?>
			<p id="access-error" role="alert"><?= $e($l10n->t('Incorrect PIN or password. If you have none, please ask the studio for it.')) ?></p>
		<?php endif; ?>
		<button type="submit"><?= $e($l10n->t('Open gallery')) ?></button>
	</form>
</section>
