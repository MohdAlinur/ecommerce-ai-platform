---
name: AuraTech Bangladesh
description: Astryx-themed dual-mode (Light + Dark) hardware specification index for BDT electronics retail and operations
colors:
  light:
    cobalt: "#0064e0"
    cobalt-hover: "#0052ba"
    cobalt-tint: "#eaf3ff"
    stone-ground: "#f2f4f6"
    surface: "#ffffff"
    stone-raised: "#e8ecef"
    stone-border: "#dce1e7"
    stone-border-strong: "#c4ccd4"
    ink: "#111315"
    ink-secondary: "#3b4046"
    ink-muted: "#5b6066"
    positive: "#15803d"
    positive-tint: "#eaf8ef"
    negative: "#d1242f"
    negative-tint: "#fdecee"
    warning: "#a16207"
    warning-tint: "#fefae8"
  dark:
    cobalt: "#2694fe"
    cobalt-hover: "#4aa8ff"
    cobalt-tint: "#16253a"
    primary: "#0b74de"
    stone-ground: "#111214"
    surface: "#1b1c1f"
    stone-raised: "#28292c"
    stone-border: "#2e3035"
    stone-border-strong: "#3f4249"
    ink: "#f5f6f8"
    ink-secondary: "#b0b3b8"
    ink-muted: "#969aa2"
    positive: "#4ade80"
    positive-tint: "#0e2a1b"
    negative: "#f87171"
    negative-tint: "#2d1417"
    warning: "#fbbf24"
    warning-tint: "#2b2110"
typography:
  display:
    fontFamily: "Archivo, system-ui, -apple-system, sans-serif"
    fontSize: "2.875rem"
    fontWeight: 500
    lineHeight: 1.06
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Archivo, system-ui, -apple-system, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 500
    lineHeight: 1.15
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Archivo, system-ui, -apple-system, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "0em"
  datum:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, monospace"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.33
    letterSpacing: "0em"
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.light.cobalt}"
    textColor: "{colors.light.surface}"
    rounded: "{rounded.md}"
    padding: "0 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.light.cobalt-hover}"
  button-carbon:
    backgroundColor: "{colors.light.ink}"
    textColor: "{colors.light.surface}"
    rounded: "{rounded.md}"
    padding: "0 16px"
    height: "36px"
  card-product:
    backgroundColor: "{colors.light.surface}"
    textColor: "{colors.light.ink}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: AuraTech Bangladesh

## Overview
**Creative North Star: "Astryx Hardware Index" (Light & Dark Mode)**

AuraTech Bangladesh pairs the **Astryx** neutral-gray and electric-blue palette with an architectural specification index for BDT electronics retail. Both **Light Mode** (`#F2F4F6` ground / `#FFFFFF` surface / `#0064E0` accent) and **Dark Mode** (`#111214` ground / `#1B1C1F` surface / `#28292C` raised / `#0B74DE`–`#2694FE` accent) are first-class, persisted in `localStorage['auratech_theme']` and applied before React mounts via an inline anti-FOUC script in `frontend/index.html`.

Product photo cutouts remain on crisp `#FFFFFF` stages inside both modes so hardware silhouettes never muddy against dark cards, while interactive controls, modals, charts, and Google Sign-In adapt seamlessly via `ThemeProvider`.

**Key Characteristics:**
- Astryx dual-theme surfaces (`bg-stone-ground`, `bg-surface`, `bg-stone-raised`) with 1px structural hairlines (`border-stone-border`) and black modal scrims (`bg-black/60`).
- Astryx Blue (`#0064E0` light / `#0B74DE`–`#2694FE` dark) reserved for primary CTAs, active filters, chart peaks, and links.
- Self-hosted **Archivo** (400/500/600) paired with **JetBrains Mono** tabular figures for all `৳` prices, SKUs, stock counts, and order IDs.
- Signature **1px hardware datum strip** carrying SKU, live stock dot, and count across product cards, buy-boxes, and comparison plates.
- 21 curated animated primitives from **Kokonut UI** (`FlowField`, `DynamicText`, `SwitchButton`, `AddToCartButton`, `ParticleButton`, `ReceiptPrinter`, `MetricCard`, `SmoothTab`, `ScrollIndex`, `StackPanel`, `AvatarPicker`, `AmountPad`, `HelpfulRating`, `AIReasoning`) and **Watermelon UI** (`FeedbackComponent`, `LabeledProgressIndicator`, `PopStepper`, `RevealAndCopy`, `TransactionList`, `ContinuousPagination`, `PriceRangeCard`).

## Colors
One cool Astryx neutral ramp for Light Mode and one deep carbon ramp for Dark Mode, accented by Astryx Blue (`#0064E0` / `#2694FE`) and `#D1242F` error red.

### Primary
- **Astryx Cobalt** (`#0064E0` light / `#2694FE` dark text & `#0B74DE` dark button fill): Hero CTA, checkout CTA, AI comparison CTA, active links, focus rings, and chart peak highlight.
- **Cobalt Hover** (`#0052BA` light / `#4AA8FF` dark): Pressed/hover state on primary actions.
- **Cobalt Tint** (`#EAF3FF` light / `#16253A` dark): Inline AI review brief surface and staff/featured tags.

### Neutral
- **Ground (`--color-stone-ground`)**: `#F2F4F6` light / `#111214` dark — page canvas, input fill, and hardware datum strips.
- **Surface (`--color-surface`)**: `#FFFFFF` light / `#1B1C1F` dark — cards, modals, header, footer, and panels (product photo cutouts stay `#FFFFFF`).
- **Raised (`--color-stone-raised`)**: `#E8ECEF` light / `#28292C` dark — secondary hover fills and muted chips.
- **Hairline Border (`--color-stone-border`)**: `#DCE1E7` light / `#2E3035` dark.
- **Ink (`--color-ink`)**: `#111315` light / `#F5F6F8` dark; secondary `#3B4046` / `#B0B3B8`; muted `#5B6066` / `#969AA2`.

### Semantic
- **Stock Positive** (`#15803D` / `#EAF8EF` light; `#4ADE80` / `#0E2A1B` dark): In-stock indicators, discount tags, paid/delivered badges.
- **Alert Negative** (`#D1242F` / `#FDECEE` light; `#F87171` / `#2D1417` dark): Out-of-stock indicators, low-stock alerts, validation errors, destructive actions.
- **Pending Warning** (`#A16207` / `#FEFAE8` light; `#FBBF24` / `#2B2110` dark): Low-stock dot (`<= 5`), unpaid/refunded indicators.

## Typography
**Interface & Display:** Self-hosted `Archivo` (`frontend/public/fonts/archivo-*.woff2`), weights 400, 500, and 600 only.
**Figures & Technical Data:** Self-hosted `JetBrains Mono` (`frontend/public/fonts/jetbrains-mono-*.woff2`) with `font-variant-numeric: tabular-nums`.

### Hierarchy
- **Display** (`500`, `32px–46px`, `1.06`, `-0.03em`): Storefront thesis headline.
- **Headline** (`500`, `24px`, `1.15`, `-0.02em`): Section titles and page headers.
- **Title** (`500`, `15px–18px`, `1.3`): Product names, modal titles, and card headings.
- **Body** (`400`, `14px`, `1.5`): Descriptions, specs, and checkout copy.
- **Datum / Meta** (`JetBrains Mono`, `400–500`, `11px–14px`, `tabular-nums`): `৳` prices, SKUs, stock counts, EMI figures, and chart axes.

## Layout
- **Container:** `max-w-[1440px]` centered with `16px` mobile / `24px` desktop horizontal padding.
- **Header:** Sticky `60px` top utility bar + `44px` horizontal category rail on desktop (`md+`).
- **Storefront Hero:** 12-column asymmetric split (`7` editorial thesis + live store datum / `5` live flagship hardware plate).
- **Admin Console:** Fixed `240px` operations sidebar (`#141618` light / `#1B1C1F` dark) beside fluid main workspace (`4` compact stat cards, interactive `MetricCard` + `TransactionList`, and a `2:1` Recharts bar chart and ranked product list).
- **Spacing Scale:** Strict 4px multiples (`4, 8, 12, 16, 20, 24, 32, 48`).

## Elevation & Depth
Flat tonal separation with 1px structural hairlines (`#DCE1E7` light / `#2E3035` dark) on static surfaces. Neutral shadows are reserved exclusively for overlays and floating drawers.

- **Dropdowns & Popovers:** `0 8px 24px rgba(0, 0, 0, 0.16)`
- **Floating Launcher:** `0 8px 24px rgba(0, 0, 0, 0.22)`
- **Modals & Slide-over Drawers:** `0 16px 48px rgba(0, 0, 0, 0.28)` over `bg-black/60` scrims.

## Shapes
Strict nested radius math across every surface—no full-pill sprawl.
- **Tags & Keycaps:** `4px–6px`
- **Buttons, Inputs, Nav Rows:** `8px`
- **Cards & Product Stages:** `12px`
- **Hero Frame, Modals, Drawers:** `16px`

## Components
- **Hardware Datum Strip (Signature):** Full-width `1px` top/bottom bordered `bg-stone-ground` bar sitting directly under product photography and at the top of the Product Detail buy-box, pairing mono SKU/code on the left with a 6px semantic status dot and stock count on the right.
- **Buttons:** `36px` standard / `44px` hero and checkout height, `8px` radius, sentence-case `500` weight, `transition-colors` + `active:scale-[0.98]`.
- **Product Card:** Crisp `#FFFFFF` `4:3` photographic stage, datum strip, title/description, inline collapsible AI review brief (`Bot`/`Globe` icon with clickable safe HTTPS Reddit/Quora/web consensus links when store reviews are empty), and bottom tabular `৳` price + `AddToCartButton`.
- **Inputs & Forms:** `bg-stone-ground` resting fill with `border-stone-border` transitioning to `bg-surface` and `border-cobalt` on focus; sentence-case labels above every control.
- **Icons:** Lucide icons globally standardized at `stroke-width: 1.5` (`16px–18px`).

## Do's and Don'ts
- **Do** format every `৳` amount, SKU, stock count, and order ID in `JetBrains Mono` with `tabular-nums`.
- **Do** keep labels, table headers, and headings in sentence case at weight `400–600`.
- **Do** use `transition-colors` or `transition-[transform,opacity]` with `cubic-bezier(0.22, 1, 0.36, 1)`.
- **Don't** add eyebrow kickers above headings, `Sparkles` icons, emojis in chrome, or `font-black` weights.
- **Don't** fabricate fallback ratings or claim live payment gateway processing where orders are recorded locally.
