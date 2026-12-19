---
version: 1
slug: "frontend-src-pages-storepage-tsx"
primary_target: "frontend/src/pages/StorePage.tsx"
related_targets: ["frontend/src/App.tsx","frontend/src/pages/ProductDetail.tsx","frontend/src/pages/CustomerDashboard.tsx","frontend/src/pages/AdminDashboard.tsx","frontend/src/pages/AuthPage.tsx"]
---

# Surface Brief — AuraTech Bangladesh Frontend

- **Scope:** Full frontend redesign (`frontend/index.html`, `frontend/src/index.css`, `frontend/src/App.tsx`, `frontend/src/components/ProductCard.tsx`, `frontend/src/pages/StorePage.tsx`, `frontend/src/pages/ProductDetail.tsx`, `frontend/src/pages/CustomerDashboard.tsx`, `frontend/src/pages/AuthPage.tsx`, `frontend/src/pages/AdminDashboard.tsx`).
- **Mode:** Persuade (Storefront home & catalog) + Operate (Product detail, checkout drawer, customer portal, admin console).
- **Audience & Job:** Tech shoppers in Bangladesh comparing authentic hardware specs, real stock, and cash vs. 12-month 0% EMI pricing in `৳` BDT; store staff managing orders, catalog, promos, and AI support guides.
- **Constraints:** Preserve all routes, API calls, cart/wishlist/compare contexts, and AI chat workflows; replace unverified claims (`PCI-DSS Encrypted Checkout`, hardcoded `4.9★` fallback) with honest copy; remove unused duplicate component files.

## Direction contract

- **THESIS:** AuraTech Bangladesh presents consumer hardware as an architectural specification index where real BDT pricing, stock availability, and side-by-side spec comparison lead, refusing the generic slate-and-indigo pill storefront template with sparkle badges and weight-900 shouting.
- **OWN-WORLD:** Warm architectural stone ground (`#f6f5f1`), crisp white hardware stages (`#ffffff`), raised stone surface (`#edeae3`), carbon ink (`#141618`), secondary `#4a4f55`, muted `#6d737a`, 1px hairlines (`rgba(20,22,24,0.09)`), and one decisive blueprint-cobalt accent (`#1d4ed8`); Archivo (400/500/600) paired with JetBrains Mono tabular figures; nested radii (`6px`/`8px`/`12px`/`16px`); signature 1px hardware datum strip across cards, buy-box, and inventory tables.
- **STORY:** Shoppers immediately see live authentic inventory and a featured flagship hardware stage, filter or compare real specs without clutter, inspect cash vs. EMI breakdown transparently, and place orders or get zero-token support answers with confidence.
- **FIRST VIEWPORT:** Quiet 60px top utility bar and horizontal category index above an asymmetric storefront hero: left editorial column with specific AuraTech hardware headline, single primary catalog CTA + quiet AI comparison trigger, and verified store facts; right flagship product stage card showcasing a real in-stock featured item with its 1px SKU/stock/BDT datum strip and direct View/Add action.
- **FORM:** Hardware Index (candidate 3 of 7), seed:475f240fa28876c0.
- **FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
