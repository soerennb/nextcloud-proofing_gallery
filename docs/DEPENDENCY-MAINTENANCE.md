# Dependency maintenance

## Routine update groups

Monthly npm patch and minor version updates use two groups: `npm-runtime` for
production dependencies and `npm-development` for development dependencies.
Runtime updates, including Vue, require manual review. Development, Composer
development and safe GitHub Actions groups remain eligible for squash
auto-merge after the required checks pass. Major updates require manual review;
Ionic packages and Vitest packages each retain a coordinated major-update group.
The seven-day cooldown applies to version updates, not security updates.

For frontend runtime updates, verify gallery and culling layouts on desktop and
at 390 px, including image reachability, filmstrips and reduced motion.

## November 2026 maintenance

The November 17 refresh updates the compatible npm patch/minor dependencies
and Composer development packages within their existing version ranges. It
also adopts fast-xml-parser 5.12.1 and jsdom 31.0.1, incorporating the pending
Dependabot parser and jsdom updates on the retained Node 24.22.1 baseline.
Stylelint remains on 17: `@nextcloud/stylelint-config` 3.2.2 requires
`stylelint ^17.9.1`, so the Stylelint 18 update must wait for a compatible
Nextcloud configuration. Vite 7, TypeScript 6.0, DBAL 3, PHPUnit 11 and the
`dev-stable33` OCP branch retain the project's compatibility baselines.

Keep the scoped `stylelint-config-recommended-vue` → `stylelint-config-html`
1.1.0 override while the Vue configuration requires `postcss-html ^1.0.0`.
Its open-ended HTML configuration range otherwise selects version 2, which
requires `postcss-html ^2.0.0` and makes the peer dependency tree inconsistent.
Remove this override once the upstream configuration supports a consistent
combination, and verify a clean `npm ci` before adoption.

The follow-redirects 1.16.2 update resolves GHSA-mrwp-f3q8-3g9p.
Minimatch 11 resolves GHSA-g3hv-75wg-m249 and the later Minimatch advisories across runtime and development
consumers. A global exact override replaces the earlier WebDAV-only 10.2.6
override so nested copies cannot retain the vulnerable implementation.

Minimatch 11 changes its parsed matcher representation and removes legacy APIs
including `makeRe`. The scoped js-beautify override therefore selects a
Glob release that supports Minimatch 11; forcing Glob 13 onto the new matcher is
not supported. Node 24.22.1 satisfies both packages' engine requirements.
Remove these overrides once the parent packages support the fixed versions.
The dependency compatibility tests cover each consumer's resolution, bounded
level-two preprocessing, WebDAV basename filtering, Glob file discovery and
EditorConfig matching. Full frontend gates additionally exercise ESLint and
the TypeScript tooling. No advisory exemptions are added.

The app requires PHP 8.2.37 or newer, with Composer resolving against that exact
minimum. PHPUnit 11 is the newest major compatible with PHP 8.2. Keep the OCP
stubs on `dev-stable33` and DBAL on 3.x to continue checking the oldest supported
Nextcloud API. Refresh Roave advisories without ignoring its PHP conflicts.
Installations with an older PHP version must upgrade PHP before updating the
app; Nextcloud 33–35 remain supported.

## October 2026 maintenance

The security refresh combines the markdown-it 15.0.3 and follow-redirects
1.16.1 fixes with DOMPurify 3.4.17 and fast-uri 3.1.9. The latter packages
remain transitive dependencies; their parents already allow these fixed
versions. Keep the production audit free of findings and do not add advisory
exceptions to the full audit.

The October frontend toolchain adopted jsdom 30 and TypeScript 6.0.3 on the
retained Node 24.22.1 baseline. The unused `baseUrl` option was removed instead
of suppressing its deprecation. Dependabot may update jsdom normally, while
TypeScript 6.1 and later remain excluded until the Vue and lint tooling support
them. The stable
Nextcloud Vite configuration still requires Vite 7; do not adopt the Vite 8
configuration while it is only available as a prerelease.

## DBAL

DBAL is a development dependency: PHPStan and the unit tests check the app
against the version Nextcloud ships. On 2027-01-01 the `stable33`, `stable34`
and `stable35` branches of `nextcloud/3rdparty` all required `^3.10.7`, so
checking against DBAL 4 would hide calls that fail on every supported server and
flag released migrations that work there. Dependabot therefore ignores DBAL
majors. Reconsider once the oldest supported Nextcloud release ships DBAL 4, and
test a fresh install and historical upgrades then; released migrations stay
unchanged.

## Braces

From October 2026 to January 2027 the CSS tooling used a vendored derivative of
`braces` with depth guards, because of
[GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm). GitHub
withdrew that advisory on 2026-10-23 as not practically exploitable. The app is
back on the official 3.0.3, which reaches it only through Stylelint and
micromatch and never ships. Upstream still has no nesting limit, so do not pass
user-controlled glob patterns to it.

## WebDAV browser bundle

`webdav` 5.12.1 is published with its own bundled copy of Minimatch, which the
global override cannot replace. The copy was 9.0.9 up to 5.11 and is now 11.0.3,
which is older than several later Minimatch advisories. It matches patterns only
when a caller passes `glob` to `getDirectoryContents`; neither
`@nextcloud/files` 4.2 nor `@nextcloud/dialogs` 8.0 does, so the matcher cannot
be reached from the file picker. Check both facts again when one of these
packages changes, and prefer a WebDAV release with a newer copy.

## HTML parser in the CSS tooling

`postcss-html` 1.8.1 requires `htmlparser2` 8, which pulls in `domutils` 3.2.2.
That version is affected by
[GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) and
[GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr), fixed
in the 4.x line only. A scoped `postcss-html` override selects `htmlparser2`
12.0.0 and `domutils` 4.1.2. Both are ES modules; the supported Node 24 line
loads them through `require()`. They are development-only and never ship with
the app. After changing the override, confirm that Stylelint still reports an
invalid property inside a Vue `<style>` block.

Remove the override once `@nextcloud/stylelint-config` accepts a
`postcss-html` release that resolves a fixed `domutils` by itself.

`@nextcloud/eslint-config` 9.1 enforces `@stylistic/list-style`: a list that
spans several lines has one entry per line. `npx eslint src --fix` applies it.

## Declaration tooling and crypto polyfills

Keep the scoped `@nextcloud/vite-config` → `vite-plugin-dts` 5.1.2 override until
the upstream configuration adopts the optional API Extractor dependency itself.
Its removal must not bring back `sprintf-js` or API Extractor. Review with a
clean install, lockfile inspection, audit, frontend gates and public CI.

The remaining Elliptic low advisory is inherited through the Vite configuration's
browser polyfills. Monitor a compatible upstream replacement without forced
major overrides. Production dependencies must continue to pass the audit without
findings. The development-only `pbkdf2` dependency is patched to 3.1.7.

## Server support policy

Support regularly maintained Nextcloud community releases. After upstream EOL,
raise the minimum in the next feature release and announce it in the changelog.
No separate legacy maintenance branch is planned. Review Nextcloud 33 support
in February 2027. Existing published packages remain available.
