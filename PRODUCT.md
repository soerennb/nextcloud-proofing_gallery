# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Photographer (owner).** Works at a desk in Nextcloud, often with hundreds to thousands of photographs per job. Culls, curates, designs and shares galleries, then collects the client's reaction and delivers finals. Uses the Studio (`#proofing_gallery`) daily; speed, keyboard work and trust in what the client sees matter most.
- **Client (couple, family, business customer).** Opens a shared link, mostly on a phone, often once or twice in total. Views, likes or picks photographs, comments, downloads. Does not know photographer jargon (cull, proof, review state, CSV) and should never have to.
- **Event guest.** Receives a personal link after an event (volume delivery), or browses a shared event or photo booth link. Wants to find their own photos quickly; may upload their own photos when the photographer collects guest uploads.
- **Managers and administrators.** Studio assistants with delegated access to galleries, and Nextcloud administrators who configure instance-wide defaults (Admin settings) and personal defaults (Personal settings).

## Product Purpose

Proofing Gallery is a native Nextcloud app for branded client delivery and collaborative photo proofing. Originals stay in Nextcloud Files; the app adds a public presentation, guest feedback, selections, secure downloads, guest uploads and volume event delivery. Success means the client finishes their task (choose, comment, download) without help, and the photographer gets a clear, actionable result without leaving Nextcloud.

## Positioning

A self-hosted alternative to hosted client-gallery services that keeps files, clients' personal data and the delivery domain under the photographer's own Nextcloud, while matching their client experience. XMP round trips (ratings, labels, client selections) connect it to Lightroom-style desktop workflows.

## Operating Context

- Project types created in the Studio: showcase, delivery, selection, proofing, receiving files (guest uploads), event delivery with personal links, photo booth with Live Push.
- Owner workspaces: Overview, Photos, Cull, Design, Share, Review, Team, Automation, Privacy, History.
- Public galleries are standard Nextcloud public links (`/s/<token>`), optionally on an approved custom domain; password and expiry come from Nextcloud.
- Languages: German and English for the public gallery and mail delivery; the owner UI follows Nextcloud.
- QA states of all gallery types are recorded in `.local/qa-matrix.json` (local only).

## Capabilities and Constraints

- Runs inside Nextcloud 35: the Studio uses `@nextcloud/vue`; public pages render as a base page with Ionic Vue.
- Public metadata disclosure starts empty; GPS, private keywords, ratings and workflow labels never reach guests.
- Source size budgets per file (`scripts/check-source-size.mjs`): .vue 650, .ts 500, .php 650 significant lines.
- Terminology: owners see photographer vocabulary (cull, pick, reject, review round); guests see customer vocabulary (favourites, my selection, send). Mapping is open work (pg-cgav.6, pg-cgav.16).

## Brand Commitments

- Product name: "Proofing Gallery". The public gallery carries the photographer's brand (logo, studio name, accent, hero image), not the app's.
- Public gallery tone: editorial, like a printed wedding portfolio ("Hochzeitsmappe"); the photographs lead, the interface recedes. (Confirmed 2026-12-10.)
- Studio: its own photographer product with a consistent Studio look across workspaces, Admin and Personal settings, rather than a generic settings dialog. (Confirmed 2026-12-10.)
- Customer view takes priority over the Studio in the 2026-12 renewal. (Confirmed 2026-12-10.)

## Evidence on Hand

- Demo photographs and QA galleries live only in the local dev stack; the repository is public and must contain no personal data, client photos or credentials.
- No testimonials, customer logos or usage figures exist; do not invent them.

## Product Principles

1. The client never needs instructions: every public state (empty, scheduled, expired, finished) explains itself in customer language.
2. Photographs first: chrome, counts and tools appear only when they help the current task.
3. The photographer can predict exactly what the client sees (design preview, status texts that match reality).
4. Privacy by default: share less, explain why, never leak recipients or metadata.
5. One task, one layer: one dialog at a time, Escape closes only the topmost layer.

## Accessibility & Inclusion

Target WCAG 2.2 AA on public and owner surfaces: text contrast at least 4.5:1, full keyboard operation, visible focus, reduced-motion support, and touch targets of at least 44 px on mobile. Layouts must work at 390 px without horizontal overflow.
