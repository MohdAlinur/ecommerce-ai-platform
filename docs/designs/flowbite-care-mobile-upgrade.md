# AuraTech Upgrade Design: Flowbite Modern Product Cards, Ordering & Care Backend+Frontend, AI Review Fix, Brand Logo, Icon Chatbot, and All-Device Compatibility

## 1. Root Causes & Objectives
1. **AI Review Summary Regression (Images 1 & 2):**
   - Previously, `analyze_product_reviews_ai` called `_call_multi_agent_llm` even when `reviews` was empty and web scraping returned nothing. After the last refactor (`review_v17`), if DuckDuckGo HTML scraping returned 0 snippets (common under DDG 202/rate-limiting), it exited early with `source: 'none'` without trying Reddit JSON search or LLM community synthesis.
   - **Fix (`review_v18`):**
     1. `_fetch_web_review_evidence(product_name)` queries Reddit public JSON search (`https://www.reddit.com/search.json?q=...&limit=3&sort=relevance`) AND DuckDuckGo HTML (Reddit/Quora/GSMArena/RTINGS/TechRadar) with strict `512_000` byte read cap, `2.5s` timeout, and `_extract_safe_https_url` validation.
     2. If live web snippets exist, ground `_call_multi_agent_llm` on them and attach verified thread `sources` (`source: 'web_community'`).
     3. If live scraping yields 0 snippets (blocked/rate-limited), **still invoke `_call_multi_agent_llm`** to summarize general model reception for `product_name` with honest `source: 'ai_overview'`, `sentiment_score: None`, `sources: []`, and safe HTTPS `search_links` for Reddit & Quora (`https://www.reddit.com/search/?q=...`, `https://www.quora.com/search?q=...`) — never fabricating fake numeric store ratings or verified thread citations.
     4. If BOTH live search AND all LLM providers fail, return `source: 'none'`, `sentiment_score: None`, `sentiment_label: 'Unrated'`, `sources: []` (preserving zero fabricated ratings).
2. **Non-Working Footer "Ordering & Care" Options (Image 3 — Full Frontend + Backend):**
   - Turn every footer option into live Astryx dual-theme pages backed by 2 consolidated Django REST endpoints (reusing existing `Order`, `Product`, `Category`, `SupportKnowledgeBase` models — no breaking migrations):
     - `GET /api/care/pages/` (`warranty`, `replacement`, `delivery`, `payments`, `track`): returns structured policy sections, live catalog/category counts, delivery rules (`৳5,000+` free, `৳120` standard), delivery SLA zones, accepted payment methods (`Card, bKash, Nagad, COD`), and matching active `SupportKnowledgeBase` guides from PostgreSQL.
     - `POST /api/care/track-order/` (rate-limited via `CareRateThrottle`): accepts `order_id` (or `transaction_id`) + `contact` (email or phone, including Bangla digits `০-৯`) verified via `hmac.compare_digest` with uniform 404 anti-enumeration; returns sanitized fulfillment status (`id`, `status`, `payment_status`, `courier_name`, masked `tracking_number`, `city`, `created_at`, `items_count`, `total_amount`, plus 7-day replacement & official warranty eligibility — never exposing street address, full email/phone, or card data).
   - Frontend: [CarePage.tsx](file:///d:/ALL%20PERSONAL%20DATA/ALINUR/Coding/ecommerce-ai-platform%20-%20updrade/frontend/src/pages/CarePage.tsx) at `/care` and `/care/:slug` (`warranty`, `replacement`, `delivery`, `payments`, `track`) using `SmoothTab`, `ParticleButton`, `LabeledProgressIndicator`, `RevealAndCopy`, and `FeedbackComponent`.
3. **Flowbite v5 Modern Product Cards & De-Cluttered Storefront (Image 4):**
   - Apply `data-theme="modern"` on `<html>` (`frontend/index.html`) while keeping Astryx Light & Dark palette tokens (`#0064E0`/`#2694FE`, `#F2F4F6`/`#FFFFFF`, `#111214`/`#1B1C1F`/`#28292C`).
   - Redesign `ProductCard.tsx` after Flowbite's **"Default list of product cards"** block:
     - **Fixed-height photo stage (`h-52 sm:h-56 w-full overflow-hidden rounded-lg bg-white p-4`)** with `h-full w-full object-contain` so every card in every grid row aligns identically (fixing the tall mouse/HDD stretch in Image 4).
     - Clean Flowbite card anatomy: Top badge (`Up to X% off` or stock status) + icon action bar (AI Review Brief, Compare, Wishlist with keyboard `focus-visible` & tooltips) -> 2-line title (`min-h-[2.5rem]`) -> compact rating/stock + SKU line -> 2 concise feature chips (`Free ৳5k+ delivery` / `Fast Delivery` + `Official Warranty`) -> collapsible inline AI Review Brief -> bottom BDT price + `AddToCartButton`.
   - De-clutter `StorePage.tsx`: remove duplicate desktop category pill bar (desktop already has `CategoryNavBar`; show horizontal category pills on `< md` only), add a clean Flowbite catalog toolbar (`Filter` drawer button on mobile/tablet + `Sort` dropdown + compact search), and eliminate visual bloat.
4. **Uploaded AuraTech Brand Logo (Image 5):**
   - Process `media_1797682932265_bfbbd892.png` locally via Pillow into transparent-background assets under `frontend/public/assets/`: `auratech-logo.png`, `auratech-logo-mark.png`, `auratech-favicon.png`. Never hotlink external URLs.
   - Create reusable `frontend/src/components/BrandLogo.tsx` and wire across `NavigationHeader`, `MobileMenu`, `AuthModal`, `AuthPage`, `Footer`, `AdminDashboard` sidebar, and `<link rel="icon">` in `frontend/index.html`.
5. **Replace All Chatbot Emojis with Proper Icons (Image 6):**
   - Remove raw emojis (`🌐`, etc.) from `backend/api/ai_services.py` prompts and templates (use semantic token `[icon:globe]` or clean headings).
   - Add `frontend/src/utils/chatIcons.ts` + inline Lucide icon mapping in `renderChatMarkdown` (`App.tsx`) to convert `[icon:*]` tokens AND any stray Unicode emojis (`🌐`, `✅`, `⚠️`, `📦`, `🚚`, `💳`, `⭐`, `🔥`, `💡`, `🔍`, `📱`, `🛡️`, etc.) into crisp Lucide icons, stripping unrecognized pictographs so zero raw emojis appear in chat UI.
6. **All-Device Responsive Compatibility (Image 7):**
   - **Aura AI Chat (`App.tsx`):** Full-viewport `inset-0 h-[100dvh] z-[120] rounded-none` on mobile (`< sm`) with scroll lock and `pb-[max(0.75rem,env(safe-area-inset-bottom))]` on composer, wider readable bubbles (`max-w-[88%]`, compact `w-6 h-6` avatar on mobile), `overflow-wrap: anywhere` on links/code; floating `420x580` card on `sm+`.
   - **Header & MobileMenu (`App.tsx`):** Clean 2-row mobile header with touch-friendly `36px+` targets, no icon cramping at `360px` width, and Care/Policy + Wishlist links inside `MobileMenu`.
   - **StorePage & Dashboards:** Collapsible mobile filter sheet on `< lg`, responsive 1/2/3/4-column Flowbite card grid, `100dvh` drawers, mobile-stacked spec rows in `ProductDetail`, and overflow-safe tables in `AdminDashboard` & `CustomerDashboard`.

## 2. Verification Plan (TDD -> Review -> Build-Fix)
- Backend TDD (`backend/api/tests.py`): test LLM web-consensus fallback when live search is empty (verifying Reddit/Quora search source links + no fabricated store rating), Reddit JSON parsing, emoji-free AI responses, and all 4 new `/api/care/*` endpoints (including PII non-leakage on `/api/care/track-order/`).
- Frontend TDD (`frontend/tests/`): test `chatIcons.ts` emoji/token parsing & stripping (zero raw emojis left), and `care` / `ProductCard` helper formatting.
- Parallel `/code-review` (Standards + Spec) -> fix findings -> `/build-fix` full verification (`manage.py check`, `manage.py test api`, `npm test`, `npm run lint`, `npm run build`).
