# Fix Spec: Dark Mode CSS Specificity Regression & DynamicText Glyph Overlap / Alignment

## Gravitas Policy Record
```json
{
  "planning": "compact",
  "context_depth": "dependency",
  "verification_depth": "impact",
  "delegation": "review-and-browser",
  "reason_codes": ["css-cascade-regression", "typography-ligature-overlap", "visual-verification-required"]
}
```

## 1. Root Cause Analysis & EGM-Hardened Fixes

### Issue 1: Dark Mode Stuck in Light Theme
- **Root cause (`frontend/src/index.css:41-42` vs `:88`):**
  - Light tokens used `:root, :root[data-theme="modern"]` — specificity `(0, 2, 0)`.
  - Dark tokens used `.dark` — specificity `(0, 1, 0)`.
  - Because `frontend/index.html` sets `<html lang="en" data-theme="modern">`, `:root[data-theme="modern"]` always beat `.dark`, locking all semantic CSS custom properties to light mode even when `.dark` was toggled.
- **Fixes (incorporating EGM review):**
  1. Scope light tokens strictly to `:root` (`(0, 1, 0)`) — never bare `[data-theme="modern"]` (which would override `ProductCard`'s `data-theme="modern"` attribute in dark mode).
  2. Scope dark tokens to `:root.dark, :root[data-theme="modern"].dark, .dark` (`(0, 3, 0)` on `<html>`, `(0, 1, 0)` on nested `.dark`), with 100% custom-property key parity between light and dark blocks and Tailwind v4 `@custom-variant dark (&:where(.dark, .dark *));`.
  3. Move `html[data-theme-reveal]` View Transition rules into `frontend/src/index.css` (explicit `z-index: 1` / `z-index: 2` + `transition: none !important` during reveal so `transition-colors` does not smear intermediate values into the View Transition snapshot).
  4. Harden `frontend/src/components/kokonutui/switch-button.tsx`: remove runtime `<style>` injection, guard `prefersReducedMotion()`, and cancel/skip active view transitions cleanly on rapid double-clicks so theme state never inverts.
  5. Align `frontend/index.html` pre-paint theme script with `resolveInitialTheme` (`stored !== 'light'`).

### Issue 2: `DynamicText` Overlapping Letters (`Verif` + overlapped `i`/`e` + `d hardware`) & Pill Alignment
- **Root cause (`frontend/src/components/kokonutui/dynamic-text.tsx` + `frontend/src/index.css:186`):**
  1. `html { text-rendering: optimizeLegibility; }` enables OpenType ligatures (`fi`, `ffi`) across adjacent inline `<span>` children inside `measureRef`, collapsing `i` to width `0` at the exact `offsetLeft` of `e`. Isolated `position: absolute` glyphs cannot ligate, stacking `i` directly on top of `e`.
  2. `cell.offsetLeft` / `measure.offsetWidth` round coordinates to integers, causing sub-pixel spacing drift at `12px`.
  3. `MorphEngine.place()` only synced `g.x` for `phase === "rest"`, leaving `"drop"`/`"fade"` glyphs permanently misaligned and `"roll"` glyphs in an infinite rAF loop when `fonts.ready` or `ResizeObserver` re-measured.
  4. Nested `inline-block align-baseline` + zero-width-space strut caused baseline sag inside the pill, and `live` flipping before `views` populated caused a 1-frame blank flash and pre-`live` kerning jump.
- **Fixes (incorporating EGM review):**
  1. Add `.no-ligatures { font-variant-ligatures: none; font-feature-settings: "liga" 0, "clig" 0, "dlig" 0, "calt" 0; }` in `frontend/src/index.css` (avoiding Tailwind v4 double-quote JSX scanner issues).
  2. Extract pure helper `frontend/src/utils/dynamicTextMeasure.ts` (`computeMeasuredTokens`) with scale-normalized (`scaleX`) sub-pixel `getBoundingClientRect()` measurement, `offsetLeft`/`offsetWidth` fallback only when `rectWidth === 0 && offsetWidth > 0`, `display: none` zero-width safety, LTR + RTL support (no artificial monotonic clamping), and right-to-left digit `slot` assignment.
  3. In `frontend/src/components/kokonutui/dynamic-text.tsx`:
     - Apply `no-ligatures` on `MorphLayer`'s `rootRef` and render `measureRef` cells + `!live` fallback cells as `inline-block whitespace-pre align-top` inside `whitespace-nowrap` (normalizing `"\n"` to `" "`).
     - Update `MorphEngine.place()` to sync `g.x = t.x; paint(g);` for all non-`"travel"` phases and kick when `tx` or `tw` changed.
     - Subscribe to both `document.fonts?.ready` and `document.fonts?.addEventListener("loadingdone", ...)` with cleanup.
     - Center cleanly with `inline-flex items-center leading-[1.2]` and keep fallback visible until `live && views.length > 0`.
  4. Keep `overflow-visible` and `leading-[1.2]` on the `StorePage.tsx` hero pill.

## 2. Test Seams (TDD)
1. `frontend/tests/themeCascade.test.ts`: Parses `frontend/src/index.css` & `frontend/index.html` to verify `@custom-variant dark`, winning dark specificity on `<html lang="en" data-theme="modern" class="dark">`, 100% light/dark token key parity, View Transition reveal CSS rules, and `.no-ligatures` rule.
2. `frontend/tests/dynamicTextMeasure.test.ts`: Tests `computeMeasuredTokens` (sub-pixel floats, CSS `scaleX` normalization, RTL descending rects, `offsetLeft` fallback, `display: none` zero-width safety, digit slot assignment) and verifies `dynamic-text.tsx` ligature-disable + `inline-block whitespace-pre` contract.
3. Live Chromium runtime verification via the `browser` subagent: verify light→dark toggle, computed dark CSS variables, and rendered `"Verified hardware"` / `"Official warranty"` glyph spacing with zero overlap.
