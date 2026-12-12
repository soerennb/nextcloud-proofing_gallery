---
name: Proofing Gallery
description: Editorial client galleries and a photographer's Studio inside Nextcloud
colors:
  studio-canvas: "#f4f5f5"
  studio-surface: "#ffffff"
  studio-surface-raised: "#eef0f0"
  studio-surface-high: "#e3e7e7"
  studio-ink: "#101519"
  studio-muted: "#586970"
  studio-accent: "#086f80"
  studio-accent-soft: "#d5f0f3"
  studio-success: "#11764e"
  studio-warning: "#a86800"
  studio-danger: "#bd3038"
  studio-dark-canvas: "#101519"
  studio-dark-surface: "#19242b"
  studio-dark-ink: "#f4f5f5"
  studio-dark-muted: "#9aabb2"
  studio-dark-accent: "#48c5d6"
  gallery-bg: "#f7f5f1"
  gallery-surface: "#ffffff"
  gallery-text: "#1c1a17"
  gallery-muted: "#67625a"
  gallery-dark-bg: "#000000"
  gallery-dark-surface: "#1c1a17"
  gallery-dark-text: "#ffffff"
  gallery-dark-muted: "#aea9a1"
  live-signal: "#d93025"
typography:
  studio-page:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
    lineHeight: 1.2
  studio-section:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "20px"
    fontWeight: 650
    lineHeight: 1.3
  studio-subsection:
    fontFamily: "Manrope Variable, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 650
    lineHeight: 1.35
  studio-wordmark:
    fontFamily: "Newsreader Variable, Georgia, serif"
  studio-token:
    fontFamily: "ui-monospace, monospace"
    fontSize: "13px"
  gallery-ui:
    fontFamily: "Geist Variable, sans-serif"
  gallery-editorial:
    fontFamily: "Newsreader Variable, Georgia, serif"
    fontSize: "clamp(32px, 5vw, 74px)"
    fontWeight: 400
    lineHeight: 0.96
    letterSpacing: "-0.035em"
rounded:
  studio: "12px"
  control: "8px"
  small: "6px"
  pill: "999px"
components:
  studio-button-primary:
    backgroundColor: "{colors.studio-accent}"
    textColor: "{colors.studio-surface}"
    rounded: "{rounded.studio}"
  studio-card:
    backgroundColor: "{colors.studio-surface}"
    textColor: "{colors.studio-ink}"
    rounded: "{rounded.studio}"
  gallery-live-badge:
    textColor: "{colors.gallery-text}"
    rounded: "{rounded.pill}"
    padding: "3px 10px"
---

# Design System: Proofing Gallery

## Overview

Two worlds share one product. The **public gallery** is the photographer's portfolio handed to a client: an editorial, printed-wedding-album feel where photographs lead and the interface recedes. The **Studio** is the photographer's own workbench: a calm teal-and-ink tool with dense information and keyboard-first operation, carried consistently into Admin and Personal settings.

Current state (2026-12): the Studio tokens below are implemented in `src/styles/studio-tokens.css` and shared by the Studio, Admin and Personal settings (`src/styles/studio.css`, `src/styles/studio-settings.css`). The public gallery uses the warm editorial palette below (`src/styles/PublicApp.css`, `src/public-shell.css`) with Geist for interface text and Newsreader for editorial titles and story copy.

**The Two Worlds Rule.** Studio tokens (`--studio-*`) never appear on public pages, and gallery tokens (`--gallery-*`) never appear in the Studio, except inside the design preview frame, which renders the real public gallery.

## Colors

### Primary

- **Studio accent** (teal, see `studio-accent`; `studio-dark-accent` in dark mode): primary actions, active navigation, focus. Soft accent fills selected rows and chips.
- **Gallery accent**: chosen per gallery by the photographer (`--gallery-accent`); readable variants are mixed toward black or white (`--gallery-accent-on-light`, `--gallery-accent-on-dark`) so text on the gallery background keeps 4.5:1.

### Neutral

- Studio: cool off-white canvas with white surfaces and two raised steps; ink near-black; muted blue-grey for secondary text.
- Gallery: light theme on a warm off-white page with white surfaces and fields; dark theme on pure black, which suits photographs. Muted text uses `gallery-muted` / `gallery-dark-muted`; never fall back to lower-contrast greys.

### Named Rules

**The Status Colours Rule.** Success, warning and danger are reserved for state (published, attention, blocked or removed); never decorate with them.

**The Live Signal Rule.** `live-signal` red appears only as the pulsing dot that marks a photo booth gallery receiving new photos.

## Typography

- **Studio:** Manrope for all interface text, in three heading steps (page, section, subsection). Newsreader appears only in the wordmark. Link tokens and other machine values use the system monospace stack (`studio-token`), truncated at the start so the distinguishing end stays visible.
- **Gallery:** Geist for interface text; Newsreader for the editorial title style and story copy. The opener title offers modern (Geist) and editorial (Newsreader) styles.

**The Balanced Headline Rule.** Headlines and empty-state titles use `text-wrap: balance`; short explanatory paragraphs use `text-wrap: pretty` and stay within about 46 characters per line in empty states.

## Layout

- Public gallery: justified photo rows below an opener (title, optional hero, count, welcome text); bottom bars for selection and guest uploads; lightbox with filmstrip. The selection pill carries the guest's status (deadline, overdue, sent with date, changes requested, approved); a finished gallery leads with a delivery banner and one large download instead. After sending a selection, a thank-you dialog shows the first chosen photo, and chips let guests filter to their sent selection or likes. Must work at 390 px without horizontal overflow, with rows continuing below the hero.
- Studio: gallery list (rows or grid) and per-gallery workspaces with a workspace switcher; long-loading workspaces show a skeleton after 120 ms.
- Studio Design tab: the live preview leads (at least 55 % of the width) with an inspector column of controls. Short choices (opening, title, typeface, layout, size, spacing, corners, theme) are segmented controls (`StudioSegmented`); the typeface options show their own font. The preview sits in a device frame on a calm stage: a browser hint for desktop, and for phone a bezel with an island around a real 390 × 844 viewport scaled to fit. Frames are outside the iframe and never change the rendered gallery. Content and access options live where they act: client order, grouping and hidden photos in Photos ("What clients see"), the preview watermark in Share.

## Elevation & Depth

Studio uses one soft card shadow (`--studio-shadow`) and a hairline control shadow; borders carry most structure. The public gallery is flat; overlays (sheets, dialogs) rely on Ionic backdrops, and only one overlay is open at a time. The selection and upload bars float as one blurred pill above the photographs.

## Shapes

Studio corners follow one scale: cards, panels and dialogs use `rounded.studio` (12 px, `--studio-radius`); buttons, fields, menus and code blocks use `rounded.control` (8 px, `--studio-radius-control`); thumbnails, chips inside cards and inline code use `rounded.small` (6 px, `--studio-radius-small`). Other values in older styles (7, 9, 10, 14 px) move to the nearest step when their component is next touched. Dark code and secret panels use `--studio-code` and `--studio-code-ink`; QR codes stay pure black on white. Counters, live badges and primary guest actions use full pills (`rounded.pill`). Public dialogs use 18 px corners (popovers and alerts 16 px); fields are white with a 1 px hairline and 12 px corners. Gallery tile radius, gap and size are per-gallery design settings; new galleries start with square tiles and a 6 px gap.

## Components

### Buttons

Studio primary buttons fill with the accent; secondary buttons are outlined with `--studio-line-strong`. Text-only tertiary buttons use accent text so they read as actions; secondary actions carry a Material icon. Destructive tertiary actions (revoke, delete, remove) add `studio-button--danger` for danger text. Help is a round (?) icon button (`GalleryHelpTopic`) beside the section it explains. In the public gallery the main guest action (for example "Send photos") is an accent pill in the bottom bar.

### Fields and disclosures

One field pattern in Studio, Admin and Personal: label above the control, at most one sentence of help below (`studio-field`, `studio-field__label`, `studio-field__help` in `src/styles/studio-settings.css`); never a placeholder in place of a label. Collapsible sections use `studio-disclosure`: a chevron after the label that turns when open, no native disclosure triangle.

### Admin and Personal

Admin and Personal settings load `src/styles/studio-tokens.css` and call `useStudioTheme` with their own root, so they share the Studio font, palette, light and dark modes and accent rules inside Nextcloud's settings frame.

### Chips

Studio status chips pair a status colour with a text label; lists show one attention chip plus "+n more". Feedback counts on photo tiles use Material icons (heart, check, comment), never Unicode or emoji glyphs. A gallery without a cover shows the icon of its kind on a neutral surface instead of a gradient.

### Navigation

Studio workspaces are reached by flat tabs with an accent underline for the current workspace; on mobile a switcher replaces them and leaves room for Nextcloud's navigation toggle. Public pages use a minimal top bar with at most two actions: search and one main action (Feedback in proofing galleries, otherwise Download), labelled on screens wider than 760 px, plus the options menu (⋯), which holds share, appearance and the rest. Each appears only when it applies (for example no search or share on an empty gallery).

## Do's and Don'ts

### Do:

- Let photographs fill the first viewport of the public gallery.
- Explain every empty, scheduled or finished state in customer words.
- Check light and dark themes, desktop and 390 px, after each visual change.

### Don't:

- Don't show photographer tools (review states, CSV, cull labels) to clients unless the gallery asks for proofing.
- Don't stack dialogs; close the topmost layer first.
- Don't introduce new greys or accents outside these tokens.
