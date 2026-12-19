# Full Frontend Upgrade (Astryx Dual-Theme + 13 Kokonut UI + 7 Watermelon UI) & Web Review Fallback

* **Date:** 2026-12-19
* **Theme Guideline:** Astryx Starter Template (`https://v0.app/templates/astryx-starter-template-zMxjBE0pwo1` / `https://astryx.atmeta.com/docs/theme`)
* **Scope:** `frontend/` (full dual-theme + 20 animated UI components) + `backend/api/ai_services.py` & `backend/api/tests.py` (Reddit/Quora/web review fallback when a product has 0 database reviews)

## 1. Astryx Starter Template Theming & Color System (Light & Dark Mode)

Following Astryx's semantic token hierarchy (`Body → Surface → Card → Muted`, `[light, dark]` paired values, crisp high-contrast neutral surfaces, and signature Astryx accent blue):

| Semantic Token | Light Mode (`:root`) | Dark Mode (`.dark`) | Role |
|---|---|---|---|
| `--color-background-body` / `--color-stone-ground` | `#F2F4F6` | `#111214` | Page canvas, datum strips, input resting fill |
| `--color-background-surface` / `--color-surface` | `#FFFFFF` | `#1B1C1F` | Cards, header, footer, drawers, modals |
| `--color-background-muted` / `--color-stone-raised` | `#E8ECEF` | `#28292C` | Hover fills, muted chips, secondary panels |
| `--color-border` / `--color-stone-border` | `#DCE1E7` | `#2E3035` | 1px structural hairlines & dividers |
| `--color-border-emphasized` / `--color-stone-border-strong` | `#C4CCD4` | `#3F4249` | Hover/strong borders, focused separators |
| `--color-text-primary` / `--color-ink` | `#111315` | `#F5F6F8` | Primary text, headings, primary dark controls |
| `--color-text-secondary` / `--color-ink-secondary` | `#4B5158` | `#B0B3B8` | Body copy, descriptions, table headers |
| `--color-text-muted` / `--color-ink-muted` | `#6B6B70` | `#8A8D93` | Metadata, hints, secondary labels |
| `--color-accent` / `--color-cobalt` | `#0064E0` | `#2694FE` | Primary CTAs, active tabs, links, focus ring |
| `--color-cobalt-hover` | `#0052BA` | `#4DA8FF` | Hover state on accent buttons |
| `--color-cobalt-tint` | `#EAF3FF` | `#16253A` | AI review brief surface, active tint chips |
| `--color-positive` / `-tint` | `#15803D` / `#ECFDF3` | `#34D399` / `#0D2B1E` | In-stock dots, paid/delivered states |
| `--color-negative` / `-tint` | `#D1242F` / `#FEF2F2` | `#F87171` / `#331518` | Out-of-stock, errors, destructive actions |
| `--color-warning` / `-tint` | `#B45309` / `#FFFBEB` | `#FBBF24` / `#33250B` | Low-stock (`<= 5`), processing/unpaid |

- **Tailwind v4 dark mode:** `@custom-variant dark (&:where(.dark, .dark *));` in `frontend/src/index.css`.
- **Zero-FOUC startup:** Inline script in `frontend/index.html` `<head>` applies `.dark` and `colorScheme` from `localStorage['auratech_theme']` (fallback `prefers-color-scheme: dark`) before first paint.
- **Surface migration:** Replace static `bg-white` on app chrome/cards/modals/inputs with `bg-surface` (keeping crisp `bg-white` strictly inside product-image photo frames so studio white-background hardware photos look clean in both light and dark modes), and ensure `bg-ink` buttons use `text-surface` (high-contrast dark text on `#F5F6F8` in dark mode).

## 2. Placement of All 20 Components (13 Kokonut UI + 7 Watermelon UI)

### Kokonut UI (`frontend/src/components/kokonutui/`)
1. **`SwitchButton`** (`switch-button.tsx`): `NavigationHeader` (`App.tsx`) global Light/Dark toggle with View Transitions circular reveal, bound to `useTheme()`.
2. **`DynamicText`** (`dynamic-text.tsx`): `StorePage.tsx` Hero headline cycling hardware categories (`["smartphones", "laptops", "audio gear", "monitors"]`) in `morph` mode.
3. **`AddToCartButton`** (`cart-button.tsx`): `ProductCard.tsx` & `StorePage.tsx` Hero Flagship Plate, controlled by `CartContext` (`quantity`, `max={product.stock}`, `onQuantityChange`, with `stopPropagation` so tapping inside a card never navigates accidentally).
4. **`ParticleButton`** (`particle-button.tsx`): `ProductDetail.tsx` (`Add to shopping bag`), `App.tsx` `CartDrawer` (`Place order` async submit), `CustomerDashboard.tsx` (`Save changes` async save).
5. **`ReceiptPrinter`** (`receipt-printer.tsx`): `App.tsx` `CartDrawer` checkout success + `CustomerDashboard.tsx` Orders thermal receipt preview, upgraded to support BDT (`৳`), `shippingFee`, and `discountAmount` matching server `OrderData.total_amount`.
6. **`MetricCard`** (`metric-card.tsx`): `AdminDashboard.tsx` Overview tab, fed real `data.sales_trend` mapped to `YYYY-MM-DD` `MetricPoint[]` via `salesTrendToMetricData()` in `৳`.
7. **`SmoothTab`** (`smooth-tab.tsx`): `ProductDetail.tsx` (`Specifications` / `Overview` / `Customer Reviews` spring-animated tabs).
8. **`ScrollIndex`** (`scroll-index.tsx`): `ProductDetail.tsx` (`scroller="window"`, `selector="h2[data-scroll-section]"`) desktop section rail jumping across Product Buy Box, Details, Spec Feedback, and Similar Hardware.
9. **`StackPanel`** (`stack-panel.tsx`): `CustomerDashboard.tsx` Preferences tab (Appearance Light/Dark wired to `useTheme()`, Default Delivery City, Quick Account Navigation).
10. **`AvatarPicker`** (`avatar-picker.tsx`): `CustomerDashboard.tsx` Profile tab alongside file upload, persisting deterministic vector avatar seed in `localStorage['auratech_avatar_seed_<userId>']`.
11. **`AmountPad`** (`amount-pad.tsx`): `StorePage.tsx` Budget Finder popover (`currency="৳"`, `max={500000}`, presets `[15000, 50000, 100000]`) setting live `maxPrice` filter (recipient header customized to AuraTech Budget Finder — zero fake `"Maya Chen"` / DiceBear requests).
12. **`HelpfulRating`** (`helpful-rating.tsx`): `ProductDetail.tsx` spec-sheet helpfulness widget (`"Was this spec sheet helpful?"`) with hardware-relevant reasons (replacing `"Code didn't work"`).
13. **`AIReasoning`** (`ai-reasoning.tsx`): `App.tsx` `AIAssistant` live thinking trace while calling `/api/chat/support/` + `ProductDetail.tsx` AI Review Brief live trace displaying real web sources (Reddit, Quora, GSMArena) returned by the backend.

*(Also keeping `flow-field.tsx` subtly in `StorePage.tsx` Hero editorial background with low opacity & `prefers-reduced-motion` support so no installed component is dead code.)*

### Watermelon UI (`frontend/src/components/`)
14. **`PriceRangeCard` (`range-selection-slider.tsx`)**: `StorePage.tsx` Catalog price range filter (`prefix="৳"`, `min={0}`, `max={250000}`, `step={1000}`) updating `minPrice` & `maxPrice` live.
15. **`ContinuousPagination` (`continuous-pagination.tsx`)**: `StorePage.tsx` Catalog grid pagination (`12` products per page, wired to our `useTheme()` instead of `next-themes`, controlled `page` + `onPageChange`).
16. **`PopStepper` (`pop-stepper.tsx`)**: `ProductDetail.tsx` buy-box quantity selector (compact inline layout, wired to our `useTheme()` instead of `next-themes`, controlled `value` + `onChange`, `min={1}`, `max={product.stock}`).
17. **`LabeledProgressIndicator` (`labeled-progress-indicator.tsx`)**: `StorePage.tsx` / `ProductDetail.tsx` loading states and `CartDrawer` order submission progress (`["Checking live stock...", "Verifying BDT pricing...", "Recording order..."]`).
18. **`RevealAndCopy` (`reveal-copy.tsx`)**: `App.tsx` `CartDrawer` order success + `CustomerDashboard.tsx` Orders card to reveal and copy `transaction_id` / `tracking_number` cleanly.
19. **`TransactionList` (`transaction-list.tsx`)**: `AdminDashboard.tsx` Overview tab (interactive expandable Recent Orders & Transactions widget mapped from real `orders`, with `"All transactions"` jumping to the Orders tab).
20. **`FeedbackComponent` (`feedback.tsx`)**: `App.tsx` Footer / `CustomerDashboard.tsx` quick thumbs-up/down store experience feedback widget (compact wrapper, persisted in `localStorage`).

## 3. Backend AI Review Fallback (Reddit / Quora / Web Pages)

When `analyze_product_reviews_ai(product_name, reviews, product_id)` receives `reviews == []` (no database reviews):
1. Call `_fetch_web_review_evidence(product_name)` which queries DuckDuckGo HTML search for `reddit.com`, `quora.com`, `gsmarena.com`, `rtings.com`, `techradar.com`, falling back to a broader `"<product> user review pros cons"` query if the strict `site:` query returns no results, extracting up to 3 cleaned snippets AND safe `https://` source links `{ url, title }`.
2. Pass those web snippets to `_call_multi_agent_llm` instructing it to synthesize an honest 1–2 sentence **web/community review brief** (citing Reddit/Quora/web consensus, never pretending they are AuraTech store buyers).
3. If LLM providers are unavailable (`None`) and web snippets were found: return an honest community brief directly from the fetched web snippets with `source: "web_community"`, `sources: [...]`, `sentiment_score: None`, `sentiment_label: "Web consensus"` (never fabricating `4.6/5` or `92/100`).
4. Only if BOTH LLM and web search return nothing: return `"No store or web reviews could be retrieved for <product> right now."`, `source: "none"`, `sources: []`, `sentiment_score: None`, `sentiment_label: "Unrated"`.
5. Update `ProductCard.tsx` and `ProductDetail.tsx` to render the web/community review brief alongside clickable safe source chips (`Reddit`, `Quora`, `Web`) and `AIReasoning`.

## 4. Compatibility & TDD Seams

- **Fix TS 6 + React 19 ESLint across all 21 installed files:**
  - Remove deprecated `baseUrl` from `tsconfig.json` & `tsconfig.app.json`.
  - Fix `components/ui/button.tsx` (`@/lib/utils`, split `buttonVariants.ts`).
  - Fix React 19 `react-hooks` lint violations in the installed Kokonut UI & Watermelon files (replace `next-themes` `useTheme()` with our `useTheme()` from `@/context/storeContexts`, no render-time `ref.current = ...` or `performance.now()` or synchronous `setState` inside `useEffect`).
- **TDD Suites:**
  - **Backend (`backend/api/tests.py`):** Verify that with 0 DB reviews, `POST /api/products/<id>/analyze-ai/` fetches Reddit/Quora/web consensus, returns `source: "web_community"` and safe `sources` (both via LLM synthesis and direct web-snippet fallback when LLM returns `None`), and never fabricates `4.6/5` (`92/100`) when both LLM and web return empty.
  - **Frontend (`frontend/tests/kokonutHelpers.test.ts`):** Pure unit tests for `theme.ts` (`normalizeTheme`, `resolveInitialTheme`, `getNextTheme`) and `kokonutAdapters.ts` (`orderToReceiptProps`, `salesTrendToMetricData`, `ordersToTransactionItems`, `paginateItems`, `buildAiReasoningSteps`).

## Verification Gate
- `backend/`: `uv run python manage.py check` + `uv run python manage.py test api` (all tests pass).
- `frontend/`: `npm test`, `npm run lint` (`0` errors, `0` warnings), `npm run build` (`tsc -b && vite build` exits `0`).
