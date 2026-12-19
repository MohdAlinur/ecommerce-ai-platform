# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are tech shoppers across Bangladesh purchasing smartphones, laptops, audio gear, storage, smartwatches, and accessories in BDT (`৳`), comparing real hardware specifications, local stock availability, and cash vs. 12-month 0% EMI pricing.

Secondary users are AuraTech store administrators managing inventory (including bulk CSV import/export), order fulfillment and courier tracking, customer records, discount codes, reviews, and the zero-token customer service knowledge base.

## Product Purpose

AuraTech Bangladesh is a full-stack electronics storefront and store-management platform. Shoppers browse categorized hardware, inspect structured technical specs and variants, compare up to four products side by side with AI assistance, and place orders with Card, bKash, Nagad, or Cash on Delivery. Staff monitor revenue, stock alerts, orders, and support guides from a dedicated operations console.

## Positioning

Combines a real-time Bangladesh BDT hardware catalog with hardware-verified AI product comparison, review sentiment synthesis, and instant database-backed customer support guides—without bloated promotional clutter or fabricated specs.

## Operating Context

Used on desktop and mobile web browsers across Bangladesh (daytime retail browsing, side-by-side spec research, quick mobile checkout, and daily back-office catalog/order operations). Prices are denominated in Bangladeshi Taka (`৳`). Orders of `৳5,000` or above qualify for free delivery (`৳120` below `৳5,000`).

## Capabilities and Constraints

- Active frontend routes: `/` (storefront highlights & full filterable catalog), `/product/:id/:slug` (product detail, gallery zoom, variants, cash vs. 12-month 0% EMI toggle, specs, reviews, AI review analysis), `/dashboard` (customer profile, address book, order tracking/cancellation, wishlist), `/admin` (analytics, orders, catalog CRUD & CSV bulk import/delete, CRM, promos & reviews, AI support KB), `/auth` (email/phone/username login, signup, Google sign-in hook).
- Persistent overlays: global header & category navigation, slide-over shopping bag & multi-step checkout drawer, 4-item comparison drawer, auth modal, and floating Aura AI shopping & support assistant.
- **Payment constraint:** Checkout records payment method and order details locally; it does not process live card charges or verify bKash/Nagad transactions via a live payment gateway. Never claim live PCI-DSS gateway certification or processed card verification.
- **Metrics constraint:** Do not fabricate fallback store ratings (such as hardcoded `4.9★`) when no approved reviews exist; show real data or omit unverified metrics.
- Backend API defaults to `http://127.0.0.1:8000/api` in local development (or `/api` in production builds) and can be configured via `VITE_API_BASE_URL`. Google Sign-In is optional and gated by `VITE_GOOGLE_CLIENT_ID` (frontend) and `GOOGLE_CLIENT_ID` (backend).

## Brand Commitments

- Brand name: **AuraTech** (AuraTech Bangladesh).
- Keep all existing routes, API integrations, localStorage contexts (cart, wishlist, compare), and AI chat session behavior intact.
- Replace unverified claims (`PCI-DSS Encrypted Checkout`, `PCI-Compliant Checkout`, hardcoded `4.9★` fallback) with honest, accurate local copy.

## Evidence on Hand

- Live Django REST backend with real product catalog, categories, orders, reviews, analytics, and `SupportKnowledgeBase` endpoints (`backend/api/views.py`, `backend/api/ai_services.py`).
- No custom brand photography or logo SVGs beyond starter assets; product photography comes from database `image_display_url` / `image_url`.

## Product Principles

1. **Hardware truth first:** Show real stock counts, accurate prices in `৳`, structured specs, and verified data—never synthetic ratings or inflated claims.
2. **Comparison without noise:** Make finding, filtering, comparing specs, and evaluating reviews effortless in both the catalog and AI assistant.
3. **Calm operational precision:** Keep storefront browsing fast and uncluttered, and make admin workflows scannable with tabular figures and clear order/stock states.
4. **Honest checkout clarity:** Clearly communicate delivery thresholds (`৳5,000+` free delivery), local payment options (Card, bKash, Nagad, COD), and order-recording status without misleading security claims.
