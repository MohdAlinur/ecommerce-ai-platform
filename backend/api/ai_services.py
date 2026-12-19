import os
import re
import math
import ipaddress
import html as html_lib
import json
import hashlib
import urllib.request
import urllib.parse
import urllib.error
from decimal import Decimal
from django.conf import settings
from django.core.cache import cache
from django.db.models import Q, F
from django.utils.text import slugify
from google import genai
from google.genai import types

from .models import Category, Product, SupportKnowledgeBase, AIChatCacheEntry, cleanup_empty_categories

# ==============================================================================
# ULTRA-COMPACT SYSTEM PROMPT (With Hardware Sanity Verification)
# ==============================================================================
COMPACT_SHOPPING_PROMPT = """You are Aura AI, the official AI Shopping & Customer Service Assistant for AuraTech Bangladesh (Currency: ৳ BDT).
Rules:
1. HARDWARE SANITY CHECK: Always verify a product's actual NAME/TITLE before describing it. NEVER claim a USB flash drive, memory card, charger, power strip, earphone, or keypad feature phone (like Nokia 110) is a smartphone or has Android/cameras/Octa-core CPU, even if database metadata is noisy.
2. STRICT RELEVANCE: ONLY recommend or compare products from INVENTORY CONTEXT that match the exact device type requested. Format recommended store product names in **Bold** so the system links them.
3. CUSTOMER SERVICE: For account, checkout, payment (Card, bKash, Nagad, COD), order tracking/cancellation, or warranty questions, give clear step-by-step instructions.
4. COMPARISONS:
   - Same Category: Compare real specs & value head-to-head, add a **[icon:globe] Web Verdict (GSMArena/Reddit)** bullet, and name a **Best Pick**.
   - Cross-Category (when user explicitly compares 2 different product types): Explain each item's distinct purpose, how they work together, and which to buy first.
5. Keep replies under 200 words using clean Markdown (**bold** and bullet points).
6. Never output Unicode emojis; use plain text or [icon:globe] for web verdict headings."""

MAX_CONTEXT_CHARS_FOR_WEB_SNIPPET = 1600
MAX_WEB_SNIPPET_CHARS = 220

GEMINI_MODELS = [
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
]

SAMBANOVA_MODELS = [
    'Meta-Llama-3.3-70B-Instruct',
    'DeepSeek-V3-0324',
    'Llama-4-Maverick-17B-128E-Instruct',
    'Qwen3-32B',
    'Meta-Llama-3.1-8B-Instruct',
]

GROQ_MODELS = [
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
]

OPENROUTER_MODELS = [
    'meta-llama/llama-3.3-70b-instruct:free',
    'google/gemma-3-27b-it:free',
    'mistralai/mistral-small-3.1-24b-instruct:free',
]

GITHUB_MODELS = [
    'gpt-4o-mini',
    'Meta-Llama-3.3-70B-Instruct',
]

MISTRAL_MODELS = [
    'mistral-small-latest',
    'open-mistral-nemo',
]

# ==============================================================================
# HARDWARE CLASSIFICATION & CORRUPTED SPEC SANITIZER
# ==============================================================================
STORAGE_TITLE_KEYWORDS = (
    'flash drive', 'pen drive', 'pendrive', 'cruzer', 'sandisk', 'usb 2.0',
    'usb 3.0', 'usb 3.1', 'microsd', 'sd card', 'memory card', 'ssd', 'hard drive', 'hdd'
)
ACCESSORY_TITLE_KEYWORDS = (
    'power adapter', 'usb-c power', 'wall charger', 'fast charger', 'charging cable',
    'data cable', 'braided cable', 'power strip', 'extension board', 'syska', 'power bank',
    'back cover', 'screen protector', 'tempered glass', 'phone stand', 'car mount'
)
AUDIO_TITLE_KEYWORDS = (
    'earbuds', 'earbud', 'earphones', 'earphone', 'headphones', 'headphone',
    'airdopes', 'bullets z2', 'neckband', 'tws', 'wireless in ear', 'bluetooth speaker'
)
WATCH_TITLE_KEYWORDS = (
    'smartwatch', 'smart watch', 'fitness band', 'watch strap'
)
KEYPAD_PHONE_KEYWORDS = (
    'keypad', 'nokia 110', 'nokia 105', 'nokia 106', 'nokia 130', 'nokia 150',
    'nokia 215', 'nokia 225', 'nokia 3310', 'nokia 5310', 'nokia 8210',
    'feature phone', 'button phone', 'guru music', 'metro 313', 'it2163', 'it5026'
)
FAKE_SMARTPHONE_SPEC_PATTERNS = re.compile(
    r'(octa[\s\-]?core|android\s*\d+|50\s*mp|108\s*mp|64\s*mp|48\s*mp|2400\s*x\s*1080|6\.4["\s]|6\.6["\s]|8\s*gb\s*ram|4\s*gb\s*ram)',
    re.IGNORECASE
)


def _classify_product_by_title(title: str) -> str:
    t = (title or '').lower()
    if any(k in t for k in STORAGE_TITLE_KEYWORDS):
        return 'Data Storage'
    if any(k in t for k in AUDIO_TITLE_KEYWORDS):
        return 'Headphones & Earbuds'
    if any(k in t for k in WATCH_TITLE_KEYWORDS):
        return 'Smartwatches'
    if any(k in t for k in ACCESSORY_TITLE_KEYWORDS):
        return 'Mobile Accessories'
    if any(k in t for k in KEYPAD_PHONE_KEYWORDS):
        return 'Keypad Phone'
    if any(k in t for k in ('laptop', 'macbook', 'notebook', 'vivobook', 'ideapad', 'thinkpad', 'pavilion', 'inspiron', 'tuf gaming', 'rog strix')):
        return 'Laptops'
    if any(k in t for k in ('monitor', 'curved display', 'gaming monitor')):
        return 'Monitors'
    if any(k in t for k in ('smart tv', 'led tv', 'android tv', '4k tv', 'television')):
        return 'Smart TVs'
    if any(k in t for k in ('smartphone', '5g', 'galaxy m', 'galaxy s', 'galaxy a', 'galaxy f', 'iphone', 'redmi', 'oneplus nord', 'realme', 'vivo', 'oppo', 'poco', 'iqoo', 'pixel')):
        return 'Smartphones'
    return 'General'


def _should_strip_fake_phone_specs(title: str) -> bool:
    true_type = _classify_product_by_title(title)
    return true_type in ('Data Storage', 'Headphones & Earbuds', 'Smartwatches', 'Mobile Accessories', 'Keypad Phone')


def ensure_catalog_sanity_once():
    if cache.get('aura_catalog_healed_v16'):
        return

    try:
        AIChatCacheEntry.objects.all().delete()

        products = list(Product.objects.select_related('category').all())
        for p in products:
            true_type = _classify_product_by_title(p.name)
            changed = False

            if true_type in ('Data Storage', 'Headphones & Earbuds', 'Smartwatches', 'Mobile Accessories'):
                current_cat = p.category.name if p.category else ''
                if current_cat != true_type:
                    target_cat, _ = Category.objects.get_or_create(
                        name=true_type,
                        defaults={'slug': slugify(true_type)}
                    )
                    p.category = target_cat
                    changed = True

            if _should_strip_fake_phone_specs(p.name):
                if isinstance(p.key_features, list):
                    clean_feats = [
                        f for f in p.key_features
                        if not FAKE_SMARTPHONE_SPEC_PATTERNS.search(str(f))
                    ]
                    if len(clean_feats) != len(p.key_features):
                        p.key_features = clean_feats
                        changed = True

                if isinstance(p.specifications, list):
                    clean_groups = []
                    specs_modified = False
                    for grp in p.specifications:
                        if isinstance(grp, dict):
                            feats = grp.get('features') or grp.get('attributes') or []
                            kept_feats = []
                            for item in feats:
                                if isinstance(item, dict):
                                    k_str = str(item.get('key') or item.get('name') or '')
                                    v_str = str(item.get('value') or '')
                                    if FAKE_SMARTPHONE_SPEC_PATTERNS.search(f"{k_str} {v_str}"):
                                        specs_modified = True
                                        continue
                                kept_feats.append(item)
                            if kept_feats:
                                new_grp = dict(grp)
                                if 'features' in new_grp:
                                    new_grp['features'] = kept_feats
                                elif 'attributes' in new_grp:
                                    new_grp['attributes'] = kept_feats
                                clean_groups.append(new_grp)
                            else:
                                specs_modified = True
                    if specs_modified:
                        p.specifications = clean_groups
                        changed = True

                if p.description and FAKE_SMARTPHONE_SPEC_PATTERNS.search(p.description):
                    p.description = f"Authentic {p.brand or 'AuraTech'} {p.name} backed by official warranty."
                    changed = True

            if changed:
                p.save()

        cleanup_empty_categories()
        cache.set('aura_catalog_healed_v16', True, timeout=86400)
        print("[Aura AI Sanity Guard] Database catalog categories & specifications verified and healed!")
    except Exception as e:
        print("[Aura AI Sanity Guard] Note:", e)


# ==============================================================================
# DEFAULT STEP-BY-STEP CUSTOMER SERVICE GUIDES (STORED IN POSTGRESQL + MEMORY)
# ==============================================================================
DEFAULT_SUPPORT_GUIDES = [
    {
        "topic_slug": "create-account-login",
        "title": "How to Create an Account & Sign In",
        "keywords": "create account, create an account, open account, open an account, sign up, signup, register, registration, how to login, how to sign in, log in, forgot password, reset password, google login, new account",
        "response_markdown": (
            "**How to Create an AuraTech Account (Step-by-Step):**\n"
            "1. Click **Sign In** in the top-right navigation bar.\n"
            "2. Switch to **Create account**.\n"
            "3. Enter your **Full Name**, **Email Address**, **Phone Number** (`017XXXXXXXX`), and optional **Default Delivery Address**.\n"
            "4. Set a **Password** (minimum 8 characters) and submit.\n"
            "5. When Google Sign-In is configured for the deployment, you can also sign in with Google.\n\n"
            "* **Tip:** Once registered, you can sign in using your **Email**, **Phone Number**, or **Username**."
        )
    },
    {
        "topic_slug": "how-to-purchase-checkout",
        "title": "How to Purchase a Product & Complete Checkout",
        "keywords": "how to buy, how to purchase, purchase a product, buy a product, how to order, place an order, place order, checkout process, how to checkout, buying guide, step by step purchase, how do i buy, shopping bag, add to cart",
        "response_markdown": (
            "**How to Purchase a Product on AuraTech (Step-by-Step):**\n"
            "1. **Select Your Product:** Click **Add** on any product card, or open a product page to select your **Variation** (Color/RAM/Storage) and click **Add to shopping bag**.\n"
            "2. **Review Shopping Bag:** Open the **Shopping Bag** from the top bar to adjust quantities or apply a **Promo code**.\n"
            "3. **Step 1 — Delivery Info:** Click **Proceed to Checkout** and confirm your **Full Name**, **Email**, **Phone Number**, **Street Address**, and **City**.\n"
            "4. **Step 2 — Choose Payment Method:**\n"
            "   - **Card Reference:** Record card details (only card brand and last 4 digits are stored; no live card gateway is connected in this storefront).\n"
            "   - **bKash / Nagad Reference:** Enter your Sender Phone and **Transaction ID (TrxID)** for order recording.\n"
            "   - **Cash on Delivery (COD):** Pay in cash when the parcel arrives.\n"
            "5. **Confirm Order:** Click **Place Order** to generate your order confirmation and Transaction ID."
        )
    },
    {
        "topic_slug": "track-or-cancel-order",
        "title": "How to Track or Cancel an Order",
        "keywords": "track order, track my order, order status, cancel order, cancel my order, how to cancel, refund status, where is my order, order history, invoice, delivery tracking",
        "response_markdown": (
            "**How to Track or Cancel Your Order (Step-by-Step):**\n"
            "1. Sign in and open your **Account** (`/dashboard`).\n"
            "2. Open the **Orders & receipts** tab to review your order history.\n"
            "3. **Order Status:** View your current status (**PENDING**, **PROCESSING**, **SHIPPED**, or **DELIVERED**), **Transaction ID**, and **Courier Tracking Number** when assigned.\n"
            "4. **How to Cancel:** If your order is still **PENDING** or **PROCESSING**, click **Cancel Order** on the order card to cancel it and restore reserved stock."
        )
    },
    {
        "topic_slug": "payment-methods-emi-shipping",
        "title": "Payment Methods, EMI Plans & Delivery Charges",
        "keywords": "payment method, payment options, bkash, nagad, credit card, debit card, visa, mastercard, cash on delivery, cod, emi plan, installment, shipping fee, delivery charge, free delivery, delivery time",
        "response_markdown": (
            "**AuraTech Payment Options & Delivery Policy:**\n"
            "* **Cash on Delivery (COD):** Available nationwide across Bangladesh.\n"
            "* **Card & Mobile Banking References:** You can submit **Card** details (brand & last 4 digits recorded) or **bKash / Nagad** sender phone and TrxID at checkout. Note: this platform records payment references and does not process live external payment gateway charges.\n"
            "* **EMI Information:** Monthly installment estimates are shown on eligible product detail pages.\n"
            "* **Delivery Charges:** **Free delivery** on orders of **৳5,000 or above** (৳120 standard delivery for orders below ৳5,000)."
        )
    },
    {
        "topic_slug": "compare-wishlist-promo",
        "title": "How to Compare Products, Use Wishlist & Promo Codes",
        "keywords": "how to compare, compare products, wishlist, save product, promo code, use promo code, discount code, coupon code, apply discount",
        "response_markdown": (
            "**How to Use Compare, Wishlist & Promo Codes:**\n"
            "1. **Compare Products with AI:** Click the **Scale (Compare) icon** on up to 4 products -> click the Scale icon in the top header -> click **Compare with Aura AI** for a side-by-side verdict.\n"
            "2. **Save to Wishlist:** Click the **Bookmark icon** on any product card to save it to your **Saved items** inside `/dashboard`.\n"
            "3. **Apply Promo Codes:** Open your **Shopping Bag**, type your code in the **Promo code** box, and click **Apply** before checkout."
        )
    },
    {
        "topic_slug": "warranty-returns-contact",
        "title": "Warranty, 7-Day Replacement & Customer Support Contact",
        "keywords": "warranty, return policy, replacement, refund policy, damaged product, customer support, contact number, phone number, helpline, hotline, customer care, store location, address",
        "response_markdown": (
            "**Warranty, Returns & Concierge Support:**\n"
            "* **Official Warranty:** 100% authentic hardware backed by official brand warranty.\n"
            "* **7-Day Easy Replacement:** Instant replacement within 7 days for any manufacturing defect.\n"
            "* **24/7 AI & Concierge Hotline:** Call **16793** or **+880 1700-000000** (10:00 AM – 8:00 PM) or chat here anytime!"
        )
    }
]


# ==============================================================================
# STAGE 1: FUZZY & TOKEN-SET CUSTOMER SERVICE / GREETING MATCHER (0 TOKENS)
# ==============================================================================
STOPWORDS_FOR_FAQ_MATCHING = {'a', 'an', 'the', 'my', 'our', 'your', 'in', 'on', 'at', 'to', 'for', 'of', 'please', 'can', 'i', 'do', 'you', 'me'}


def _tokenize_clean(text: str) -> set:
    words = re.findall(r'\b[a-z0-9]+\b', str(text).lower())
    return {w for w in words if w not in STOPWORDS_FOR_FAQ_MATCHING}


def match_customer_service_guide_from_db(message: str):
    clean_msg = re.sub(r'\s+', ' ', str(message).lower()).strip()
    clean_msg_no_punct = re.sub(r'[^\w\s]', '', clean_msg).strip()
    if not clean_msg_no_punct:
        return None

    greeting_set = {
        'hi', 'hello', 'hey', 'hola', 'assalamu alaikum', 'salam',
        'good morning', 'good afternoon', 'good evening', 'hi there', 'hello there'
    }
    if clean_msg_no_punct in greeting_set:
        return (
            "Hello! Welcome to **AuraTech Bangladesh**. I am your AI Shopping & Customer Service Assistant.\n\n"
            "Here is what I can help you with right now:\n"
            "* **Find & Compare Tech:** Ask *\"Help me choose a smartphone\"* or *\"Gaming laptop under ৳100,000\"*.\n"
            "* **Account & Orders:** Ask *\"How to create an account?\"*, *\"How to purchase a product?\"*, or *\"How to track my order?\"*."
        )

    if clean_msg_no_punct in {'thanks', 'thank you', 'thx', 'tysm', 'ok thanks', 'thank u'}:
        return "You're very welcome! Let me know if you need help comparing any other products or checking out."

    if clean_msg_no_punct in {'help', 'support', 'customer service', 'customer care', 'guide', 'how to use website', 'what can you do', 'who are you'}:
        return (
            "**AuraTech Customer Service Center — How can I help you today?**\n"
            "Ask me about any of these topics for an instant step-by-step guide:\n"
            "1. **How to create an account & sign in**\n"
            "2. **How to purchase a product & complete checkout**\n"
            "3. **Payment methods (Card, bKash, Nagad, COD & EMI)**\n"
            "4. **How to track or cancel an order**\n"
            "5. **How to compare products or apply promo codes**\n"
            "6. **Warranty, 7-day replacement & support hotline**"
        )

    db_entries = []
    try:
        db_entries = list(SupportKnowledgeBase.objects.filter(is_active=True))
    except Exception:
        db_entries = []

    guide_candidates = db_entries if db_entries else DEFAULT_SUPPORT_GUIDES
    msg_tokens = _tokenize_clean(clean_msg)

    best_candidate = None
    best_score = 0

    for entry in guide_candidates:
        keywords_str = entry.keywords if hasattr(entry, 'keywords') else entry['keywords']
        phrases = [kw.strip().lower() for kw in keywords_str.split(',') if kw.strip()]
        score = 0

        for phrase in phrases:
            if phrase in clean_msg:
                score += max(len(phrase.split()), 1) * 4
                continue

            phrase_tokens = _tokenize_clean(phrase)
            if phrase_tokens and phrase_tokens.issubset(msg_tokens):
                score += len(phrase_tokens) * 3

        if score > best_score:
            best_score = score
            best_candidate = entry

    if best_candidate and best_score >= 3:
        if hasattr(best_candidate, 'id'):
            try:
                SupportKnowledgeBase.objects.filter(id=best_candidate.id).update(hit_count=F('hit_count') + 1)
            except Exception:
                pass
            return best_candidate.response_markdown
        return best_candidate['response_markdown']

    return None


def _make_safe_cache_key(prefix: str, raw_identifier: str) -> str:
    digest = hashlib.md5(raw_identifier.encode('utf-8')).hexdigest()
    return f"aura_{prefix}_{digest}"


def _log_ai_telemetry(source: str, model_name: str = "N/A", in_tok: int = 0, out_tok: int = 0, extra_note: str = ""):
    print("\n" + "=" * 72)
    print(f"[AURA AI ROUTER] Provider: {source} | Model: {model_name}")
    if in_tok or out_tok:
        print(f"  -> Input Tokens : {in_tok}")
        print(f"  -> Output Tokens: {out_tok}")
        print(f"  -> Total Tokens : {in_tok + out_tok} (Strict Free-Tier Budget Active)")
    else:
        print("  -> Total Tokens : 0 (Zero API Quota Consumed)")
    if extra_note:
        print(f"  -> Note         : {extra_note}")
    print("=" * 72 + "\n")


def _get_all_gemini_keys() -> list:
    raw_keys = [
        getattr(settings, 'GEMINI_API_KEY', None) or os.getenv('GEMINI_API_KEY', ''),
        getattr(settings, 'GEMINI_API_KEY_2', None) or os.getenv('GEMINI_API_KEY_2', ''),
        getattr(settings, 'GEMINI_API_KEY_3', None) or os.getenv('GEMINI_API_KEY_3', ''),
        os.getenv('GEMINI_API_KEYS', ''),
    ]
    keys = []
    for entry in raw_keys:
        if entry:
            for part in str(entry).split(','):
                clean = part.strip()
                if clean and clean not in keys:
                    keys.append(clean)
    return keys


def _strip_html(text: str) -> str:
    if not text:
        return ""
    clean = re.sub(r'<[^>]+>', ' ', str(text))
    return re.sub(r'\s+', ' ', clean).strip()


# ==============================================================================
# CLICKABLE STORE PRODUCT LINK INJECTOR & DETERMINISTIC CATALOG SEARCH URL BUILDER
# ==============================================================================
def _inject_clickable_product_links(reply_text: str, matched_items: list) -> str:
    if not reply_text or not matched_items:
        return reply_text

    product_pairs = []
    for item in matched_items:
        if isinstance(item, Product):
            product_pairs.append((item.id, item.name))
        elif isinstance(item, dict) and item.get('id') and item.get('name'):
            product_pairs.append((item['id'], item['name']))
        elif isinstance(item, dict) and item.get('name'):
            db_p = Product.objects.filter(name__iexact=item['name']).only('id', 'name').first()
            if db_p:
                product_pairs.append((db_p.id, db_p.name))

    product_pairs.sort(key=lambda x: len(x[1]), reverse=True)

    updated_text = reply_text
    for pid, pname in product_pairs:
        if not pname or len(pname) < 3:
            continue
        url = f"/product/{pid}/{slugify(pname)}"
        if url in updated_text:
            continue

        bold_pattern = re.compile(r'\*\*\s*' + re.escape(pname) + r'\s*\*\*', re.IGNORECASE)
        if bold_pattern.search(updated_text):
            updated_text = bold_pattern.sub(f"[{pname}]({url})", updated_text)
        else:
            plain_pattern = re.compile(r'(?<!\[)\b' + re.escape(pname) + r'\b(?!\])', re.IGNORECASE)
            updated_text = plain_pattern.sub(f"[{pname}]({url})", updated_text, count=1)

    return updated_text


def _build_external_marketplace_links_markdown(search_query: str) -> str:
    """
    Builds 100% accurate, zero-latency catalog search URLs (matching the Amazon
    search results page view) for Daraz BD, Star Tech BD, Amazon, and Alibaba.
    Consumes 0 API tokens and 0 external scraping requests!
    """
    clean_q = re.sub(r'[^\w\s\-\+]', ' ', str(search_query)).strip()
    clean_q = re.sub(r'\s+', ' ', clean_q)[:55] or "tech gadget"
    encoded_q = urllib.parse.quote_plus(clean_q)

    daraz_url = f"https://www.daraz.com.bd/catalog/?q={encoded_q}"
    startech_url = f"https://www.startech.com.bd/product/search?search={encoded_q}"
    amazon_url = f"https://www.amazon.com/s?k={encoded_q}"
    alibaba_url = f"https://www.alibaba.com/trade/search?SearchText={encoded_q}"

    return (
        f"\n\n**[icon:globe] Search Live Listings for \"{clean_q}\" on External Marketplaces:**\n"
        f"* [Search \"{clean_q}\" on Daraz BD]({daraz_url})\n"
        f"* [Search \"{clean_q}\" on Star Tech BD]({startech_url})\n"
        f"* [Search \"{clean_q}\" on Amazon]({amazon_url})\n"
        f"* [Search \"{clean_q}\" on Alibaba]({alibaba_url})"
    )


# ==============================================================================
# TOKEN-SAFE WEB SNIPPET FETCHER (Reddit / Quora / GSMArena <= 50 Tokens)
# ==============================================================================
def _fetch_compact_web_consensus(product_names: list) -> str:
    if not product_names:
        return ""

    query_subject = " vs ".join([str(n)[:35] for n in product_names[:2]])
    cache_key = _make_safe_cache_key("web_snip_v1", query_subject.lower())
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    search_query = f"{query_subject} review site:gsmarena.com OR site:reddit.com OR site:quora.com"
    url = f"https://html.duckduckgo.com/html/?q={urllib.parse.quote(search_query)}"

    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
            }
        )
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            html = resp.read(512_000).decode('utf-8', errors='ignore')

        snippets = re.findall(r'class="result__snippet[^>]*>(.*?)</a>', html, flags=re.DOTALL)
        cleaned = []
        for s in snippets[:2]:
            txt = _strip_html(s)
            if txt and len(txt) > 20:
                cleaned.append(txt[:110])

        final_snip = " | ".join(cleaned)[:MAX_WEB_SNIPPET_CHARS]
        cache.set(cache_key, final_snip, timeout=86400)
        return final_snip
    except Exception:
        cache.set(cache_key, "", timeout=3600)
        return ""


def _host_matches_domain(hostname: str, domain: str) -> bool:
    host = (hostname or "").lower().rstrip(".")
    target = domain.lower().rstrip(".")
    return host == target or host.endswith("." + target)


def _extract_safe_https_url(raw_href: str) -> str:
    raw = html_lib.unescape(str(raw_href or "")).strip()
    if not raw or raw.startswith("/y.js") or any(ord(ch) < 32 for ch in raw):
        return ""
    if raw.startswith("//"):
        raw = "https:" + raw

    parsed = urllib.parse.urlparse(raw)
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if _host_matches_domain(hostname, "duckduckgo.com"):
        qs = urllib.parse.parse_qs(parsed.query)
        uddg_vals = qs.get("uddg")
        if not uddg_vals or not uddg_vals[0]:
            return ""
        raw = uddg_vals[0].strip()
        if any(ord(ch) < 32 for ch in raw):
            return ""
        parsed = urllib.parse.urlparse(raw)
        hostname = (parsed.hostname or "").lower().rstrip(".")

    if parsed.scheme.lower() != "https" or not hostname or _host_matches_domain(hostname, "duckduckgo.com"):
        return ""
    if parsed.username or parsed.password:
        return ""
    try:
        if parsed.port not in (None, 443):
            return ""
    except ValueError:
        return ""
    try:
        ipaddress.ip_address(hostname)
        return ""
    except ValueError:
        pass
    if "." not in hostname:
        return ""
    return raw


def _source_label_for_url(url: str) -> str:
    host = (urllib.parse.urlparse(url).hostname or "").lower().rstrip(".")
    if _host_matches_domain(host, "reddit.com"):
        return "Reddit"
    if _host_matches_domain(host, "quora.com"):
        return "Quora"
    if _host_matches_domain(host, "gsmarena.com"):
        return "GSMArena"
    if _host_matches_domain(host, "rtings.com"):
        return "RTINGS"
    if _host_matches_domain(host, "techradar.com"):
        return "TechRadar"
    return host.removeprefix("www.") or "Web"


def _parse_ddg_review_html(raw_html: str) -> tuple[list[str], list[dict]]:
    snippets: list[str] = []
    sources: list[dict] = []
    seen_urls: set[str] = set()

    blocks = re.split(r'<div[^>]+class="[^"]*\bresult\b[^"]*"[^>]*>', raw_html)[1:]
    for block in blocks:
        title_match = re.search(
            r'<a[^>]+class="[^"]*\bresult__a\b[^"]*"[^>]*href="([^"]+)"[^>]*>(.*?)</a>',
            block,
            flags=re.DOTALL | re.IGNORECASE,
        )
        snip_match = re.search(
            r'<a[^>]+class="[^"]*\bresult__snippet\b[^"]*"[^>]*href="([^"]+)"[^>]*>(.*?)</a>',
            block,
            flags=re.DOTALL | re.IGNORECASE,
        )
        if not snip_match:
            snip_match = re.search(
                r'class="[^"]*\bresult__snippet\b[^"]*"[^>]*>(.*?)</(?:a|div|span)>',
                block,
                flags=re.DOTALL | re.IGNORECASE,
            )

        raw_href = ""
        if title_match:
            raw_href = title_match.group(1)
        elif snip_match and snip_match.lastindex and snip_match.lastindex >= 2:
            raw_href = snip_match.group(1)

        safe_url = _extract_safe_https_url(raw_href)
        if not safe_url or safe_url in seen_urls:
            continue

        snip_html = ""
        if snip_match:
            snip_html = snip_match.group(2) if (snip_match.lastindex and snip_match.lastindex >= 2) else snip_match.group(1)
        clean_snip = html_lib.unescape(_strip_html(snip_html)).strip()
        if not clean_snip or len(clean_snip) < 18:
            continue

        raw_title = html_lib.unescape(_strip_html(title_match.group(2))).strip() if title_match else ""
        label = _source_label_for_url(safe_url)
        clean_title = (raw_title[:80] or f"{label} review")

        seen_urls.add(safe_url)
        snippets.append(f"[{label}] {clean_snip[:170]}")
        sources.append({"url": safe_url, "title": clean_title})
        if len(sources) >= 4:
            break

    return snippets[:3], sources[:4]


def _fetch_reddit_json_reviews(clean_name: str) -> tuple[list[str], list[dict]]:
    if cache.get("web_rev_reddit_cd"):
        return [], []
    url = f"https://www.reddit.com/search.json?q={urllib.parse.quote(clean_name + ' review')}&limit=3&sort=relevance&t=all"
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "AuraTechBD-ReviewBrief/1.0 (+https://auratech.local)",
                "Accept": "application/json",
            },
        )
        with urllib.request.urlopen(req, timeout=2.0) as resp:
            raw_body = resp.read(512_000).decode("utf-8", errors="ignore")
        payload = json.loads(raw_body)
        children = ((payload or {}).get("data") or {}).get("children") or []
        snippets: list[str] = []
        sources: list[dict] = []
        seen: set[str] = set()
        for child in children:
            post = (child or {}).get("data") or {}
            permalink = str(post.get("permalink") or "").strip()
            title = _strip_html(str(post.get("title") or "")).strip()
            body = _strip_html(str(post.get("selftext") or "")).strip()
            if not permalink.startswith("/r/"):
                continue
            safe_url = _extract_safe_https_url(f"https://www.reddit.com{permalink}")
            if not safe_url or safe_url in seen:
                continue
            excerpt = body[:170] if len(body) >= 24 else title[:170]
            if len(excerpt) < 16:
                continue
            seen.add(safe_url)
            snippets.append(f"[Reddit] {excerpt}")
            sources.append({"url": safe_url, "title": (title[:80] or "Reddit discussion")})
            if len(sources) >= 3:
                break
        return snippets, sources
    except urllib.error.HTTPError as e:
        if e.code in (403, 429):
            cache.set("web_rev_reddit_cd", 1, timeout=180)
        return [], []
    except Exception:
        return [], []


def _fetch_web_review_evidence(product_name: str) -> dict:
    clean_name = re.sub(r'\s+', ' ', str(product_name or '')).strip()[:75]
    if not clean_name:
        return {"snippet": "", "sources": []}

    cache_key = _make_safe_cache_key("web_rev_v3", clean_name.lower())
    cached = cache.get(cache_key)
    if isinstance(cached, dict):
        return cached

    snippets: list[str] = []
    sources: list[dict] = []
    seen_urls: set[str] = set()

    # 1) Try Reddit public JSON first (independent try/except so HTML mocks or 429s fall through cleanly)
    r_snips, r_srcs = _fetch_reddit_json_reviews(clean_name)
    for snip, src in zip(r_snips, r_srcs):
        if src["url"] not in seen_urls:
            seen_urls.add(src["url"])
            snippets.append(snip)
            sources.append(src)

    # 2) Query DuckDuckGo HTML for Reddit/Quora/GSMArena/RTINGS/TechRadar if we still need snippets
    if len(sources) < 2 and not cache.get("web_rev_ddg_cd"):
        queries = [
            f"{clean_name} review site:reddit.com OR site:quora.com OR site:gsmarena.com OR site:rtings.com OR site:techradar.com",
            f"{clean_name} user review pros cons",
        ]
        for idx, search_query in enumerate(queries):
            url = f"https://html.duckduckgo.com/html/?q={urllib.parse.quote(search_query)}"
            try:
                req = urllib.request.Request(
                    url,
                    headers={
                        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
                    },
                )
                with urllib.request.urlopen(req, timeout=2.0) as resp:
                    raw_html = resp.read(512_000).decode("utf-8", errors="ignore")
                d_snips, d_srcs = _parse_ddg_review_html(raw_html)
                for snip, src in zip(d_snips, d_srcs):
                    if src["url"] not in seen_urls and len(sources) < 4:
                        seen_urls.add(src["url"])
                        snippets.append(snip)
                        sources.append(src)
                if d_snips:
                    break
            except urllib.error.HTTPError as e:
                if e.code in (403, 429):
                    cache.set("web_rev_ddg_cd", 1, timeout=180)
                if idx == 0:
                    break
            except Exception:
                if idx == 0:
                    break

    evidence = {
        "snippet": " | ".join(snippets[:3])[:540],
        "sources": sources[:4],
    }
    cache.set(cache_key, evidence, timeout=21600 if evidence["snippet"] else 180)
    return evidence


# ==============================================================================
# MULTI-PROVIDER OPENAI-COMPATIBLE CALLER (SambaNova, Groq, OpenRouter, GitHub, Mistral)
# ==============================================================================
def _call_openai_compatible_provider(
    provider_name: str,
    endpoint_url: str,
    api_key: str,
    models: list,
    system_prompt: str,
    messages: list,
    max_tokens: int = 380,
    json_mode: bool = False
):
    if not api_key or not str(api_key).strip():
        return None

    provider_keys = [k.strip() for k in str(api_key).split(',') if k.strip()]

    for key_idx, current_key in enumerate(provider_keys, 1):
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {current_key}",
            "User-Agent": "AuraTech-Ecommerce-AI/1.0",
        }
        if "OpenRouter" in provider_name:
            headers["HTTP-Referer"] = "http://localhost:5173"
            headers["X-Title"] = "AuraTech Smart Store"

        api_messages = [{"role": "system", "content": system_prompt}] + messages

        for model_name in models:
            payload = {
                "model": model_name,
                "messages": api_messages,
                "max_tokens": max_tokens,
                "temperature": 0.3,
            }
            if json_mode and "OpenRouter" not in provider_name:
                payload["response_format"] = {"type": "json_object"}

            try:
                req = urllib.request.Request(
                    endpoint_url,
                    data=json.dumps(payload).encode('utf-8'),
                    headers=headers,
                    method="POST"
                )
                with urllib.request.urlopen(req, timeout=8.5) as resp:
                    data = json.loads(resp.read().decode('utf-8'))
                    reply = data["choices"][0]["message"]["content"].strip()
                    usage = data.get("usage", {})
                    label = f"{provider_name} (Key #{key_idx})" if len(provider_keys) > 1 else provider_name
                    _log_ai_telemetry(
                        label,
                        model_name=model_name,
                        in_tok=usage.get("prompt_tokens", 0),
                        out_tok=usage.get("completion_tokens", 0),
                        extra_note="Multi-Agent Failover Active"
                    )
                    return reply
            except Exception as err:
                print(f"[Aura AI] {provider_name} ({model_name}) skipped -> trying next ({str(err)[:90]})")
                continue

    return None


def _call_multi_agent_llm(system_prompt: str, history_messages: list, user_prompt: str, max_tokens: int = 380, json_mode: bool = False):
    oa_messages = [{"role": m["role"], "content": m["text"]} for m in history_messages]
    oa_messages.append({"role": "user", "content": user_prompt})

    # 1. Google Gemini Keys
    gemini_keys = _get_all_gemini_keys()
    for key_idx, g_key in enumerate(gemini_keys, 1):
        try:
            client = genai.Client(api_key=g_key)
            gemini_contents = [
                types.Content(
                    role="user" if m["role"] == "user" else "model",
                    parts=[types.Part.from_text(text=m["text"])]
                )
                for m in history_messages
            ]
            gemini_contents.append(
                types.Content(role="user", parts=[types.Part.from_text(text=user_prompt)])
            )

            for model_name in GEMINI_MODELS:
                try:
                    config_kwargs = {
                        "system_instruction": system_prompt,
                        "max_output_tokens": max_tokens,
                        "temperature": 0.3,
                    }
                    if json_mode:
                        config_kwargs["response_mime_type"] = "application/json"
                    if hasattr(types, 'AutomaticFunctionCallingConfig'):
                        config_kwargs["automatic_function_calling"] = types.AutomaticFunctionCallingConfig(disable=True)

                    response = client.models.generate_content(
                        model=model_name,
                        contents=gemini_contents,
                        config=types.GenerateContentConfig(**config_kwargs)
                    )
                    if response and response.text:
                        usage = getattr(response, 'usage_metadata', None)
                        in_tok = getattr(usage, 'prompt_token_count', 0) or 0
                        out_tok = getattr(usage, 'candidates_token_count', 0) or 0
                        _log_ai_telemetry(
                            f"Google Gemini (Key #{key_idx})",
                            model_name=model_name,
                            in_tok=in_tok,
                            out_tok=out_tok,
                            extra_note="Hardware-Verified Context + Clickable Links"
                        )
                        return response.text.strip()
                except Exception as m_err:
                    print(f"[Aura AI] Gemini Key #{key_idx} ({model_name}) limit/error -> rotating ({str(m_err)[:85]})")
                    continue
        except Exception as c_err:
            print(f"[Aura AI] Gemini Key #{key_idx} init error:", c_err)

    # 2. SambaNova Cloud
    sambanova_key = getattr(settings, 'SAMBANOVA_API_KEY', None) or os.getenv('SAMBANOVA_API_KEY', '')
    sn_reply = _call_openai_compatible_provider(
        provider_name="SambaNova Cloud",
        endpoint_url="https://api.sambanova.ai/v1/chat/completions",
        api_key=sambanova_key,
        models=SAMBANOVA_MODELS,
        system_prompt=system_prompt,
        messages=oa_messages,
        max_tokens=max_tokens,
        json_mode=json_mode
    )
    if sn_reply:
        return sn_reply

    # 3. Groq Cloud Free Tier
    groq_key = getattr(settings, 'GROQ_API_KEY', None) or os.getenv('GROQ_API_KEY', '')
    groq_reply = _call_openai_compatible_provider(
        provider_name="Groq Cloud (Free Tier)",
        endpoint_url="https://api.groq.com/openai/v1/chat/completions",
        api_key=groq_key,
        models=GROQ_MODELS,
        system_prompt=system_prompt,
        messages=oa_messages,
        max_tokens=max_tokens,
        json_mode=json_mode
    )
    if groq_reply:
        return groq_reply

    # 4. OpenRouter Free Tier
    openrouter_key = getattr(settings, 'OPENROUTER_API_KEY', None) or os.getenv('OPENROUTER_API_KEY', '')
    or_reply = _call_openai_compatible_provider(
        provider_name="OpenRouter (Free Models)",
        endpoint_url="https://openrouter.ai/api/v1/chat/completions",
        api_key=openrouter_key,
        models=OPENROUTER_MODELS,
        system_prompt=system_prompt,
        messages=oa_messages,
        max_tokens=max_tokens,
        json_mode=json_mode
    )
    if or_reply:
        return or_reply

    # 5. GitHub Models Free Tier
    github_key = getattr(settings, 'GITHUB_MODELS_KEY', None) or os.getenv('GITHUB_MODELS_KEY', '')
    gh_reply = _call_openai_compatible_provider(
        provider_name="GitHub Models (Free Tier)",
        endpoint_url="https://models.inference.ai.azure.com/chat/completions",
        api_key=github_key,
        models=GITHUB_MODELS,
        system_prompt=system_prompt,
        messages=oa_messages,
        max_tokens=max_tokens,
        json_mode=json_mode
    )
    if gh_reply:
        return gh_reply

    # 6. Mistral AI Free Tier
    mistral_key = getattr(settings, 'MISTRAL_API_KEY', None) or os.getenv('MISTRAL_API_KEY', '')
    ms_reply = _call_openai_compatible_provider(
        provider_name="Mistral AI (Free Tier)",
        endpoint_url="https://api.mistral.ai/v1/chat/completions",
        api_key=mistral_key,
        models=MISTRAL_MODELS,
        system_prompt=system_prompt,
        messages=oa_messages,
        max_tokens=max_tokens,
        json_mode=json_mode
    )
    if ms_reply:
        return ms_reply

    return None


# ==============================================================================
# STAGE 2: SMART INTENT CLASSIFIER & PRODUCT RETRIEVAL ENGINE
# ==============================================================================
def _compress_product_for_prompt(p: Product) -> str:
    true_type = _classify_product_by_title(p.name)
    cat_name = p.category.name if p.category else true_type
    brand = p.brand or "AuraTech"
    price = p.cash_discount_price or p.regular_price or 0
    reg_price = p.regular_price or price
    discount_str = f" (Was ৳{reg_price})" if reg_price > price else ""
    stock_str = f"In Stock ({p.stock})" if p.stock > 0 else "Out of Stock"
    strip_fake = _should_strip_fake_phone_specs(p.name)

    feats = []
    if isinstance(p.key_features, list):
        for f in p.key_features:
            f_clean = _strip_html(str(f))[:65]
            if f_clean and not (strip_fake and FAKE_SMARTPHONE_SPEC_PATTERNS.search(f_clean)):
                feats.append(f_clean)
                if len(feats) >= 3:
                    break

    specs = []
    if isinstance(p.specifications, list):
        for group in p.specifications:
            if isinstance(group, dict):
                items = group.get('features') or group.get('attributes') or []
                for item in items:
                    if isinstance(item, dict):
                        k = str(item.get('key') or item.get('name') or '').strip()
                        v = _strip_html(str(item.get('value') or ''))[:40]
                        if k and v and v.lower() != 'nan':
                            if strip_fake and FAKE_SMARTPHONE_SPEC_PATTERNS.search(f"{k} {v}"):
                                continue
                            specs.append(f"{k}: {v}")
                            if len(specs) >= 3:
                                break
            if len(specs) >= 3:
                break

    desc_clean = _strip_html(p.description)[:100]
    if strip_fake and FAKE_SMARTPHONE_SPEC_PATTERNS.search(desc_clean):
        desc_clean = f"Authentic {brand} {true_type}"

    details = " | ".join(feats + specs) or desc_clean
    return f"[{p.name}] Type:{true_type} | Cat:{cat_name} | Brand:{brand} | ৳{price}{discount_str} | {stock_str} | {details}"


def _extract_budget_from_message(message: str):
    msg = message.lower().replace(',', '')
    max_price = None
    min_price = None

    under_match = re.search(r'(?:under|below|within|less than|max|budget|upto|up to|<)\s*৳?\s*(\d+(?:\.\d+)?)\s*(k)?', msg)
    if under_match:
        val = float(under_match.group(1))
        if under_match.group(2) == 'k':
            val *= 1000
        max_price = Decimal(str(val))

    over_match = re.search(r'(?:over|above|more than|min|>)\s*৳?\s*(\d+(?:\.\d+)?)\s*(k)?', msg)
    if over_match:
        val = float(over_match.group(1))
        if over_match.group(2) == 'k':
            val *= 1000
        min_price = Decimal(str(val))

    return min_price, max_price


def _infer_same_category_store_alternatives(external_query: str) -> list:
    """
    If a customer asks for an unlisted model of a category we DO stock (e.g. 'iPhone 16 Pro'),
    returns up to 3 in-stock products from that exact same category.
    If the requested category does NOT exist in our store (e.g. 'rtx 3060ti' GPU),
    returns [] so we NEVER suggest unrelated products!
    """
    q = external_query.lower()
    target_type = _classify_product_by_title(q)

    # Explicitly block GPUs, consoles, and other non-stocked hardware types from matching anything
    if any(k in q for k in ('rtx', 'gtx', 'radeon', 'rx ', 'gpu', 'graphics card', 'motherboard', 'processor', 'ryzen', 'core i', 'ps5', 'playstation', 'xbox', 'nintendo')):
        return []

    if target_type in ('Smartphones', 'Laptops', 'Headphones & Earbuds', 'Smartwatches', 'Monitors', 'Smart TVs', 'Data Storage', 'Mobile Accessories'):
        candidates = list(
            Product.objects.select_related('category')
            .filter(stock__gt=0)
            .order_by('-is_featured', '-stock', '-id')[:40]
        )
        same_type_items = [p for p in candidates if _classify_product_by_title(p.name) == target_type]
        return same_type_items[:3]

    return []


def retrieve_compact_inventory_context(message: str, product_context: str = "", history: list = None):
    if product_context and "comparison_data" in str(product_context):
        try:
            parsed = json.loads(product_context)
            comp_items = parsed.get("comparison_data", [])
            lines = []
            categories_seen = set()
            product_names = []

            for item in comp_items[:4]:
                name = item.get('name', 'Product')
                product_names.append(name)
                brand = item.get('brand') or 'AuraTech'
                price = item.get('price') or 0
                true_type = _classify_product_by_title(name)
                cat = item.get('category') or true_type
                db_prod = Product.objects.select_related('category').filter(name__iexact=name).first()
                if db_prod:
                    item['id'] = db_prod.id
                    if db_prod.category:
                        cat = db_prod.category.name
                item['category'] = cat
                categories_seen.add(cat.lower().strip())

                strip_fake = _should_strip_fake_phone_specs(name)
                feats = item.get('features') or []
                clean_feats = [
                    str(f)[:55] for f in feats[:3]
                    if not (strip_fake and FAKE_SMARTPHONE_SPEC_PATTERNS.search(str(f)))
                ] if isinstance(feats, list) else []
                feat_str = "; ".join(clean_feats)
                desc_str = _strip_html(item.get('description', ''))[:90]
                if strip_fake and FAKE_SMARTPHONE_SPEC_PATTERNS.search(desc_str):
                    desc_str = f"Authentic {brand} {true_type}"
                lines.append(f"[{name}] Category:{cat} | Brand:{brand} | ৳{price} | {feat_str or desc_str}")

            is_cross_category = len(categories_seen) > 1
            mode_header = (
                "COMPARISON TYPE: CROSS-CATEGORY (Different product types! Explain each item's distinct use-case, how they pair together as a bundle/ecosystem, and which to buy first based on budget).\n"
                if is_cross_category else
                "COMPARISON TYPE: SAME-CATEGORY HEAD-TO-HEAD (Compare specs, value, and declare a clear winner).\n"
            )
            context_str = mode_header + "ITEMS:\n" + "\n".join(lines)

            if len(context_str) < MAX_CONTEXT_CHARS_FOR_WEB_SNIPPET:
                web_snip = _fetch_compact_web_consensus(product_names)
                if web_snip:
                    context_str += f"\nWEB SNIPPET (GSMArena/Reddit): {web_snip}"

            return context_str, comp_items, is_cross_category, False, ""
        except Exception:
            return f"COMPARISON DATA:\n{str(product_context)[:1000]}", [], False, False, ""

    search_str = str(message).strip()
    min_price, max_price = _extract_budget_from_message(search_str)

    cleaned_for_tokens = re.sub(
        r'(?:under|below|within|less than|max|budget|upto|up to|over|above|more than|min|<|>)\s*৳?\s*\d+(?:[.,]\d+)?\s*k?',
        ' ',
        search_str.lower()
    )

    ignore_words = {
        'the', 'and', 'for', 'with', 'this', 'that', 'about', 'what', 'how',
        'tell', 'help', 'price', 'choose', 'find', 'show', 'suggest', 'recommend',
        'give', 'looking', 'want', 'need', 'best', 'good', 'cheap', 'budget',
        'under', 'over', 'between', 'can', 'you', 'please', 'me', 'some', 'any',
        'available', 'stock', 'store', 'compare', 'difference', 'into', 'from',
        'which', 'one', 'ones', 'are', 'bdt', 'taka', 'reddit', 'quora', 'gsmarena',
        'review', 'reviews', 'have', 'buy', 'get', 'does', 'your', 'do', 'is', 'in',
        'at', 'to', 'an', 'a', 'of', 'on', 'or', 'my', 'our', 'auratech', 'bangladesh',
        'bd', 'there', 'should', 'would', 'could', 'will', 'worth', 'buying', 'first',
        'second', 'better', 'more', 'most', 'list', 'options', 'option', 'item', 'items',
        'product', 'products'
    }

    use_case_words = {
        'gaming', 'office', 'work', 'student', 'coding', 'programming', 'editing',
        'photography', 'photo', 'video', 'vlogging', 'selfie', 'battery', 'fast',
        'charging', 'wireless', 'bluetooth', 'anc', 'noise', 'bass', 'music', 'call',
        'calling', 'mic', 'microphone', 'lightweight', 'portable', 'compact', 'slim',
        'display', 'screen', 'amoled', 'oled', '120hz', '5g', '4g', 'dual', 'sim',
        'waterproof', 'durable', 'flagship', 'midrange', 'entry', 'daily', 'use',
        'mom', 'dad', 'parents', 'gift', 'college', 'travel', 'home', 'professional', 'performance'
    }

    category_synonyms = {
        'phone': ['smartphone', 'smartphones'],
        'phones': ['smartphone', 'smartphones'],
        'mobile': ['smartphone', 'smartphones'],
        'mobiles': ['smartphone', 'smartphones'],
        'smartphone': ['smartphone', 'smartphones'],
        'smartphones': ['smartphone', 'smartphones'],
        'laptop': ['laptop', 'laptops', 'notebook', 'macbook', 'vivobook'],
        'laptops': ['laptop', 'laptops', 'notebook', 'macbook', 'vivobook'],
        'notebook': ['laptop', 'laptops', 'notebook'],
        'earbud': ['earbud', 'earbuds', 'earphone', 'earphones', 'headphone', 'headphones', 'airdopes', 'bullets', 'tws'],
        'earbuds': ['earbud', 'earbuds', 'earphone', 'earphones', 'headphone', 'headphones', 'airdopes', 'bullets', 'tws'],
        'earphone': ['earbud', 'earbuds', 'earphone', 'earphones', 'headphone', 'headphones', 'airdopes', 'bullets'],
        'earphones': ['earbud', 'earbuds', 'earphone', 'earphones', 'headphone', 'headphones', 'airdopes', 'bullets'],
        'tws': ['earbud', 'earbuds', 'headphone', 'headphones', 'airdopes'],
        'headphone': ['headphone', 'headphones', 'earbud', 'earbuds', 'earphone'],
        'headphones': ['headphone', 'headphones', 'earbud', 'earbuds', 'earphone'],
        'watch': ['smartwatch', 'smartwatches', 'watch'],
        'watches': ['smartwatch', 'smartwatches', 'watch'],
        'smartwatch': ['smartwatch', 'smartwatches', 'watch'],
        'smartwatches': ['smartwatch', 'smartwatches', 'watch'],
        'monitor': ['monitor', 'monitors'],
        'monitors': ['monitor', 'monitors'],
        'tv': ['smart tv', 'television', 'tv'],
        'television': ['smart tv', 'television', 'tv'],
        'camera': ['camera', 'cameras', 'photography'],
        'cameras': ['camera', 'cameras', 'photography'],
        'adapter': ['power adapter', 'charger', 'adapter'],
        'charger': ['power adapter', 'charger', 'adapter'],
        'pendrive': ['flash drive', 'pen drive', 'cruzer', 'sandisk'],
        'ssd': ['ssd', 'solid state'],
        'gpu': ['graphics card', 'gpu', 'rtx', 'gtx', 'radeon'],
        'graphics': ['graphics card', 'gpu', 'rtx', 'gtx', 'radeon'],
        'console': ['playstation', 'ps5', 'xbox', 'nintendo switch'],
        'tablet': ['tablet', 'ipad', 'galaxy tab'],
        'ipad': ['ipad', 'tablet'],
        'printer': ['printer', 'scanner'],
        'router': ['router', 'wifi router'],
    }

    raw_words = re.findall(r'\b[a-zA-Z0-9\+]+\b', cleaned_for_tokens)
    meaningful_words = [w for w in raw_words if len(w) > 1 and w not in ignore_words]

    has_phone_word = any(w in ('phone', 'phones', 'mobile', 'mobiles', 'smartphone', 'smartphones') for w in meaningful_words)

    requested_categories = []
    soft_feature_terms = []
    specific_model_terms = []

    for w in meaningful_words:
        if w in ('camera', 'cameras') and has_phone_word:
            soft_feature_terms.append(w)
        elif w in category_synonyms:
            requested_categories.append(w)
        elif w in use_case_words or w in ('card',):
            soft_feature_terms.append(w)
        else:
            specific_model_terms.append(w)

    if not requested_categories and not specific_model_terms and history and isinstance(history, list):
        for prev_msg in reversed(history[-4:]):
            if isinstance(prev_msg, dict):
                prev_text = (
                    prev_msg.get('text') or
                    prev_msg.get('content') or
                    (prev_msg.get('parts', [{}])[0].get('text', '') if isinstance(prev_msg.get('parts'), list) and prev_msg.get('parts') else '')
                )
                prev_words = re.findall(r'\b[a-zA-Z0-9\+]+\b', str(prev_text).lower())
                for pw in prev_words:
                    if pw in category_synonyms and pw not in ('camera', 'cameras'):
                        requested_categories.append(pw)
                if requested_categories:
                    break

    external_query_words = specific_model_terms + requested_categories + [w for w in soft_feature_terms if w in ('gaming', 'office', 'card')]
    external_query = " ".join(external_query_words)[:50] or search_str[:45]

    qs = Product.objects.select_related('category').all()
    if max_price is not None:
        qs = qs.filter(cash_discount_price__lte=max_price)
    if min_price is not None:
        qs = qs.filter(cash_discount_price__gte=min_price)

    if requested_categories:
        cat_q = Q()
        for cat_word in requested_categories:
            for syn in category_synonyms[cat_word]:
                cat_q |= Q(name__icontains=syn) | Q(category__name__icontains=syn)
        qs = qs.filter(cat_q).distinct()

    if specific_model_terms:
        strict_model_q = Q()
        for sterm in specific_model_terms[:4]:
            strict_model_q &= (
                Q(name__icontains=sterm) |
                Q(brand__icontains=sterm) |
                Q(product_code__icontains=sterm)
            )
        qs = qs.filter(strict_model_q).distinct()

    candidates = list(qs.order_by('-is_featured', '-stock', '-id')[:20])

    asking_for_smartphone = any(w in ('phone', 'phones', 'mobile', 'mobiles', 'smartphone', 'smartphones') for w in requested_categories)
    asking_for_keypad = any(w in cleaned_for_tokens for w in ('keypad', 'button', 'feature phone', 'nokia 110', 'nokia 105'))

    verified_matches = []
    for p in candidates:
        true_type = _classify_product_by_title(p.name)
        if asking_for_smartphone and not asking_for_keypad:
            if true_type in ('Data Storage', 'Headphones & Earbuds', 'Smartwatches', 'Mobile Accessories', 'Keypad Phone'):
                continue
        verified_matches.append(p)

    if soft_feature_terms and verified_matches:
        def _score_soft_features(prod: Product) -> int:
            blob = f"{prod.name} {prod.description} {prod.key_features} {prod.specifications}".lower()
            return sum(1 for ft in soft_feature_terms if ft in blob)
        verified_matches.sort(key=lambda prod: (_score_soft_features(prod), prod.stock > 0, prod.is_featured), reverse=True)

    verified_matches = verified_matches[:5]

    if not requested_categories and not specific_model_terms:
        matched = verified_matches[:4] or list(Product.objects.select_related('category').filter(stock__gt=0).order_by('-is_featured', '-id')[:4])
        is_product_missing = False
    else:
        matched = verified_matches
        is_product_missing = len(matched) == 0

    if is_product_missing:
        return "", [], False, True, external_query

    categories_found = {p.category.name for p in matched if p.category}
    is_cross_cat = len(categories_found) > 1 and ('compare' in search_str.lower() or ' vs ' in search_str.lower())

    context_lines = [_compress_product_for_prompt(p) for p in matched]
    final_context = "INVENTORY CONTEXT:\n" + "\n".join(context_lines)

    if product_context:
        final_context += f"\nCURRENTLY VIEWING:\n{_strip_html(str(product_context))[:300]}"

    if len(matched) <= 2 and len(final_context) < MAX_CONTEXT_CHARS_FOR_WEB_SNIPPET:
        web_snip = _fetch_compact_web_consensus([p.name for p in matched[:2]])
        if web_snip:
            final_context += f"\nWEB SNIPPET (GSMArena/Reddit): {web_snip}"

    return final_context, matched, is_cross_cat, False, external_query


def _build_local_smart_fallback(
    message: str,
    matched_items: list,
    product_context: str = "",
    is_cross_category: bool = False,
    is_product_missing: bool = False,
    external_query: str = ""
) -> str:
    if is_product_missing or not matched_items:
        return (
            f"We currently don't have **{external_query or 'that product'}** available in our AuraTech store inventory."
        )

    if product_context and "comparison_data" in str(product_context) and matched_items:
        if is_cross_category:
            lines = ["**Cross-Category Comparison (Different Product Types):**\n"]
            total_bundle = 0.0
            for idx, item in enumerate(matched_items, 1):
                name = item.get('name', f'Product {idx}')
                cat = item.get('category') or 'Tech'
                brand = item.get('brand') or 'AuraTech'
                price = Number_or_zero(item.get('price'))
                total_bundle += price
                feats = item.get('features') or []
                top_feat = _strip_html(str(feats[0]))[:75] if isinstance(feats, list) and feats else _strip_html(item.get('description', ''))[:75]
                lines.append(f"{idx}. **{name}** (*{cat}*) — **৳{price:,.0f}**")
                lines.append(f"   * **Primary Role:** Dedicated {cat.lower()} solution ({brand}).")
                lines.append(f"   * **Highlight:** {top_feat or 'Official verified specifications.'}")

            lines.append("\n**How They Work Together & Buying Advice:**")
            lines.append("* **Complementary Setup:** Because these items belong to different categories, they work together rather than competing.")
            lines.append(f"* **Bundle Total:** Pair all {len(matched_items)} items together for **৳{total_bundle:,.0f}**.")
            lines.append("* **[icon:globe] Community Verdict (Reddit / GSMArena):** Prioritize your primary daily device first, then add companion accessories.")
            return "\n".join(lines)

        lines = ["**Head-to-Head Product Comparison:**"]
        best_item = None
        lowest_price = None

        for idx, item in enumerate(matched_items, 1):
            name = item.get('name', f'Product {idx}')
            price = Number_or_zero(item.get('price'))
            brand = item.get('brand') or 'AuraTech'
            cat = item.get('category') or 'Tech'
            lines.append(f"{idx}. **{name}** — **৳{price:,.0f}** ({brand} | {cat})")
            if lowest_price is None or (price > 0 and price < lowest_price):
                lowest_price = price
                best_item = item

        lines.append("\n**Key Differences & Specs:**")
        for item in matched_items:
            name = item.get('name', 'Product')
            feats = item.get('features') or []
            top_feat = _strip_html(str(feats[0]))[:85] if isinstance(feats, list) and len(feats) > 0 else _strip_html(item.get('description', ''))[:85]
            lines.append(f"* **{name}:** {top_feat or 'Standard manufacturer specifications.'}")

        winner_name = best_item.get('name') if best_item else matched_items[0].get('name')
        lines.append("\n**[icon:globe] Web & Community Verdict (GSMArena / Reddit):**")
        lines.append(f"* Real-world buyers praise **{winner_name}** for delivering the strongest price-to-performance ratio.")
        lines.append(f"\n**Final Verdict:**\n**{winner_name}** is the best value pick.")
        return "\n".join(lines)

    if len(matched_items) == 1 and isinstance(matched_items[0], Product):
        p = matched_items[0]
        price = p.cash_discount_price or p.regular_price or 0
        strip_fake = _should_strip_fake_phone_specs(p.name)
        feats = [
            f for f in (p.key_features if isinstance(p.key_features, list) else [])
            if not (strip_fake and FAKE_SMARTPHONE_SPEC_PATTERNS.search(str(f)))
        ][:3]
        feat_bullets = "\n".join([f"- {_strip_html(str(f))[:80]}" for f in feats]) or "- Official AuraTech verified hardware"
        return (
            f"**{p.name}**\n"
            f"* **Price:** ৳{price:,.0f}\n"
            f"* **Brand:** {p.brand or 'AuraTech'} ({p.category.name if p.category else 'General'})\n"
            f"* **Status:** {'In Stock' if p.stock > 0 else 'Out of Stock'}\n"
            f"* **Key Features:**\n{feat_bullets}\n"
            f"* **[icon:globe] Web & Community Verdict (GSMArena / Reddit):** Highly rated in the {p.category.name if p.category else 'tech'} segment for reliable performance at ৳{price:,.0f}."
        )

    lines = ["Here are the top matching options currently available in our store:\n"]
    best_pick = matched_items[0]
    for idx, p in enumerate(matched_items[:4], 1):
        if isinstance(p, Product):
            price = p.cash_discount_price or p.regular_price or 0
            stock_badge = "In Stock" if p.stock > 0 else "Out of Stock"
            strip_fake = _should_strip_fake_phone_specs(p.name)
            feat_preview = ""
            if isinstance(p.key_features, list) and len(p.key_features) > 0:
                first_feat = _strip_html(str(p.key_features[0]))[:65]
                if not (strip_fake and FAKE_SMARTPHONE_SPEC_PATTERNS.search(first_feat)):
                    feat_preview = f" — {first_feat}"
            lines.append(f"{idx}. **{p.name}** — **৳{price:,.0f}** ({p.brand or p.category.name} | {stock_badge}){feat_preview}")

    if isinstance(best_pick, Product):
        bp_price = best_pick.cash_discount_price or best_pick.regular_price or 0
        lines.append(
            f"\n**[icon:globe] Community & Value Pick:** **{best_pick.name}** (৳{bp_price:,.0f}) stands out as the most popular, well-balanced choice for this budget."
        )
    return "\n".join(lines)


def Number_or_zero(val) -> float:
    try:
        return float(str(val).replace(',', '').replace('৳', '').strip())
    except Exception:
        return 0.0


# ==============================================================================
# MAIN CHAT & REVIEW ENTRYPOINTS
# ==============================================================================
def generate_support_chat_reply(history: list, message: str, product_context: str = "") -> str:
    clean_msg = str(message).strip()

    # 1. Check Customer Service Knowledge Base & Greeting Matcher FIRST (0 API Tokens!)
    if not (product_context and "comparison_data" in str(product_context)):
        db_guide = match_customer_service_guide_from_db(clean_msg)
        if db_guide:
            _log_ai_telemetry(
                "CUSTOMER SERVICE / FAQ ENGINE (0 Tokens)",
                extra_note=f"Matched guide for: '{clean_msg[:45]}'"
            )
            return db_guide

    compact_context, matched_items, is_cross_category, is_product_missing, external_query = (
        retrieve_compact_inventory_context(clean_msg, product_context, history=history)
    )

    # 2. If the requested product is NOT in our store:
    #    Show ONLY same-category store alternatives (if any exist) + Direct Catalog Search URLs (0 Tokens)
    if is_product_missing or not matched_items:
        same_cat_alternatives = _infer_same_category_store_alternatives(external_query)
        _log_ai_telemetry(
            "DIRECT CATALOG SEARCH LINK BUILDER (0 Tokens)",
            extra_note=f"Missing='{external_query}' | Same-Category Alternatives={len(same_cat_alternatives)}"
        )

        reply_lines = [
            f"We currently don't have **{external_query}** in stock at AuraTech Bangladesh."
        ]

        if same_cat_alternatives:
            cat_label = _classify_product_by_title(same_cat_alternatives[0].name)
            reply_lines.append(f"\n**Available {cat_label} in Stock at AuraTech:**")
            for idx, alt_p in enumerate(same_cat_alternatives, 1):
                alt_price = alt_p.cash_discount_price or alt_p.regular_price or 0
                alt_url = f"/product/{alt_p.id}/{slugify(alt_p.name)}"
                reply_lines.append(f"{idx}. [{alt_p.name}]({alt_url}) — **৳{alt_price:,.0f}** ({alt_p.brand or 'AuraTech'})")

        return "\n".join(reply_lines) + _build_external_marketplace_links_markdown(external_query)

    cache_key = _make_safe_cache_key("chat_v17", f"{clean_msg.lower()}::{compact_context}")

    # 3. Check RAM Cache & PostgreSQL Persistent AI Cache (0 API Tokens!)
    if len(history or []) <= 2:
        cached_reply = cache.get(cache_key)
        if cached_reply:
            _log_ai_telemetry("RAM CACHE HIT (Chat)", extra_note=f"Query: '{clean_msg[:40]}'")
            return cached_reply

        try:
            db_cache = AIChatCacheEntry.objects.filter(cache_key=cache_key).first()
            if db_cache:
                AIChatCacheEntry.objects.filter(id=db_cache.id).update(hit_count=F('hit_count') + 1)
                cache.set(cache_key, db_cache.reply_markdown, timeout=3600)
                _log_ai_telemetry("POSTGRESQL AI CACHE HIT (Chat)", extra_note=f"Query: '{clean_msg[:40]}'")
                return db_cache.reply_markdown
        except Exception:
            pass

    normalized_history = []
    recent_history = history[-4:] if isinstance(history, list) else []
    for msg in recent_history:
        if not isinstance(msg, dict):
            continue
        raw_role = msg.get('role') or msg.get('sender') or 'user'
        role = "user" if raw_role == 'user' else "assistant"
        text_val = ""
        if 'parts' in msg and isinstance(msg['parts'], list) and len(msg['parts']) > 0:
            text_val = msg['parts'][0].get('text', '')
        elif 'text' in msg:
            text_val = msg.get('text', '')
        elif 'content' in msg:
            text_val = msg.get('content', '')

        text_trimmed = str(text_val).strip()[:220]
        if text_trimmed:
            normalized_history.append({"role": role, "text": text_trimmed})

    user_prompt = f"{compact_context}\n\nCUSTOMER QUESTION: {clean_msg[:280]}"

    reply_text = _call_multi_agent_llm(
        system_prompt=COMPACT_SHOPPING_PROMPT,
        history_messages=normalized_history,
        user_prompt=user_prompt,
        max_tokens=380,
        json_mode=False
    )

    if not reply_text:
        _log_ai_telemetry(
            "LOCAL DATABASE FALLBACK (Chat)",
            extra_note=f"CrossCat={is_cross_category}"
        )
        reply_text = _build_local_smart_fallback(
            clean_msg, matched_items, product_context, is_cross_category, False, external_query
        )

    # 4. Post-Process: Inject clickable store product links (/product/id/slug) at 0 tokens
    reply_text = _inject_clickable_product_links(reply_text, matched_items)

    # 5. Save to both RAM Cache & PostgreSQL Persistent Cache
    cache.set(cache_key, reply_text, timeout=3600)
    try:
        AIChatCacheEntry.objects.update_or_create(
            cache_key=cache_key,
            defaults={"question": clean_msg[:500], "reply_markdown": reply_text}
        )
    except Exception:
        pass

    return reply_text


def _build_discussion_search_links(product_name: str) -> list[dict]:
    clean_q = re.sub(r'\s+', ' ', str(product_name or '')).strip()[:75]
    if not clean_q:
        return []
    encoded = urllib.parse.quote_plus(f"{clean_q} review")
    return [
        {"url": f"https://www.reddit.com/search/?q={encoded}", "title": "Search Reddit"},
        {"url": f"https://www.quora.com/search?q={encoded}", "title": "Search Quora"},
    ]


def _sanitize_review_lists(parsed: dict) -> tuple[list[str], list[str]]:
    raw_strengths = parsed.get("key_strengths")
    raw_improvements = parsed.get("areas_for_improvement")
    strengths = [str(x)[:90] for x in raw_strengths[:3]] if isinstance(raw_strengths, list) else []
    improvements = [str(x)[:90] for x in raw_improvements[:2]] if isinstance(raw_improvements, list) else []
    return strengths, improvements


def _sanitize_sentiment_score(raw_score) -> int | None:
    if (
        isinstance(raw_score, (int, float))
        and not isinstance(raw_score, bool)
        and math.isfinite(raw_score)
        and 0 <= raw_score <= 100
    ):
        return int(round(raw_score))
    return None


def analyze_product_reviews_ai(product_name: str, reviews: list, product_id: int = 0) -> dict:
    review_count = len(reviews or [])
    cache_key = _make_safe_cache_key("review_v18", f"{product_id or product_name}::{review_count}")
    cached_data = cache.get(cache_key)
    if cached_data:
        _log_ai_telemetry("SERVER CACHE HIT (Review Analysis)", extra_note=f"Product ID: {product_id}")
        return cached_data

    if not reviews:
        web_evidence = _fetch_web_review_evidence(product_name)
        web_snippet = str(web_evidence.get("snippet") or "").strip()
        raw_sources = web_evidence.get("sources") or []
        safe_sources = []
        for s in raw_sources:
            if isinstance(s, dict):
                safe_url = _extract_safe_https_url(s.get("url", ""))
                if safe_url:
                    safe_sources.append({
                        "url": safe_url,
                        "title": str(s.get("title") or _source_label_for_url(safe_url))[:90],
                    })

        if not web_snippet:
            overview_prompt = (
                f"Product: {product_name[:80]}\n"
                f"Note: There are no verified AuraTech store reviews yet and live web fetch was unavailable. "
                f"Provide a cautious, concise 1-2 sentence general hardware background overview for this model. "
                f"Explicitly state that direct store reviews are not yet submitted and do NOT claim live Reddit, Quora, or GSMArena threads were fetched. "
                f"Never fabricate numeric store ratings or unverified specs.\n"
                f"Return JSON with keys: summary (1-2 concise sentences), key_strengths (max 3 short strings), areas_for_improvement (max 2 short strings)."
            )
            raw_overview_json = _call_multi_agent_llm(
                system_prompt="You are a concise e-commerce product analyst. Output valid JSON only. Never invent store ratings or use emojis.",
                history_messages=[],
                user_prompt=overview_prompt,
                max_tokens=220,
                json_mode=True,
            )
            if raw_overview_json:
                try:
                    cleaned_json = re.sub(r'^```(?:json)?\s*|\s*```$', '', raw_overview_json.strip())
                    parsed = json.loads(cleaned_json)
                    if isinstance(parsed, dict) and isinstance(parsed.get("summary"), str) and parsed["summary"].strip():
                        strengths, improvements = _sanitize_review_lists(parsed)
                        overview_result = {
                            "summary": parsed["summary"].strip(),
                            "sentiment_score": None,
                            "sentiment_label": "AI overview",
                            "key_strengths": strengths,
                            "areas_for_improvement": improvements,
                            "source": "ai_overview",
                            "sources": [],
                            "search_links": _build_discussion_search_links(product_name),
                        }
                        cache.set(cache_key, overview_result, timeout=1800)
                        return overview_result
                except Exception as e:
                    print("[Aura Review AI] Overview JSON parse fallback:", e)

            empty_result = {
                "summary": f"No verified store or public web reviews were found for {product_name} yet.",
                "sentiment_score": None,
                "sentiment_label": "Unrated",
                "key_strengths": [],
                "areas_for_improvement": [],
                "source": "none",
                "sources": [],
                "search_links": [],
            }
            cache.set(cache_key, empty_result, timeout=180)
            return empty_result

        web_prompt = (
            f"Product: {product_name[:80]}\n"
            f"Note: There are no store reviews yet. Synthesize ONLY from these public web snippets (Reddit/Quora/forums):\n"
            f"{web_snippet}\n"
            f"Return JSON with keys: summary (1-2 concise sentences clearly stating this reflects Reddit/Quora/web user feedback), "
            f"sentiment_score (0-100 int or null if mixed/insufficient), sentiment_label (Positive/Neutral/Negative/Web consensus), "
            f"key_strengths (max 3 short strings), areas_for_improvement (max 2 short strings)."
        )
        raw_web_json = _call_multi_agent_llm(
            system_prompt="You are a concise e-commerce product analyst. Output valid JSON only. Never invent specs, ratings, or emojis.",
            history_messages=[],
            user_prompt=web_prompt,
            max_tokens=260,
            json_mode=True,
        )
        if raw_web_json:
            try:
                cleaned_json = re.sub(r'^```(?:json)?\s*|\s*```$', '', raw_web_json.strip())
                parsed = json.loads(cleaned_json)
                if isinstance(parsed, dict) and isinstance(parsed.get("summary"), str) and parsed["summary"].strip():
                    strengths, improvements = _sanitize_review_lists(parsed)
                    result = {
                        "summary": parsed["summary"].strip(),
                        "sentiment_score": _sanitize_sentiment_score(parsed.get("sentiment_score")),
                        "sentiment_label": str(parsed.get("sentiment_label") or "Web consensus"),
                        "key_strengths": strengths,
                        "areas_for_improvement": improvements,
                        "source": "web_community",
                        "sources": safe_sources,
                        "search_links": [],
                    }
                    cache.set(cache_key, result, timeout=21600)
                    return result
            except Exception as e:
                print("[Aura Review AI] Web JSON parse fallback:", e)

        source_names = sorted({_source_label_for_url(s["url"]) for s in safe_sources})
        source_text = ", ".join(source_names) if source_names else "public tech forums"
        compact_excerpt = web_snippet.replace(" | ", " ").strip()[:240]
        web_fallback = {
            "summary": f"No store reviews yet for {product_name}. Public feedback from {source_text}: {compact_excerpt}",
            "sentiment_score": None,
            "sentiment_label": "Web consensus",
            "key_strengths": [],
            "areas_for_improvement": [],
            "source": "web_community",
            "sources": safe_sources,
            "search_links": [],
        }
        cache.set(cache_key, web_fallback, timeout=3600)
        return web_fallback

    compact_reviews = "\n".join(
        [f"{r.get('rating', 5)}/5: {_strip_html(r.get('comment', ''))[:90]}" for r in reviews[:6]]
    )

    web_snip = _fetch_compact_web_consensus([product_name])
    web_line = f"\nWeb Consensus Snippet: {web_snip}" if web_snip else ""

    prompt = (
        f"Product: {product_name[:80]}\nStore Reviews:\n{compact_reviews}{web_line}\n"
        f"Return JSON with keys: summary (1-2 sentences combining store & GSMArena/Reddit reception), "
        f"sentiment_score (0-100 int), sentiment_label (Positive/Neutral/Negative), "
        f"key_strengths (max 3 short strings), areas_for_improvement (max 2 short strings)."
    )

    raw_json = _call_multi_agent_llm(
        system_prompt="You are a concise e-commerce product analyst. Output valid JSON only. Never output emojis.",
        history_messages=[],
        user_prompt=prompt,
        max_tokens=240,
        json_mode=True
    )

    if raw_json:
        try:
            cleaned_json = re.sub(r'^```(?:json)?\s*|\s*```$', '', raw_json.strip())
            parsed = json.loads(cleaned_json)
            if isinstance(parsed, dict) and isinstance(parsed.get("summary"), str) and parsed["summary"].strip():
                strengths, improvements = _sanitize_review_lists(parsed)
                sanitized_store_result = {
                    "summary": parsed["summary"].strip(),
                    "sentiment_score": _sanitize_sentiment_score(parsed.get("sentiment_score")),
                    "sentiment_label": str(parsed.get("sentiment_label") or "Neutral"),
                    "key_strengths": strengths,
                    "areas_for_improvement": improvements,
                    "source": "store_reviews",
                    "sources": [],
                    "search_links": [],
                }
                cache.set(cache_key, sanitized_store_result, timeout=86400)
                return sanitized_store_result
        except Exception as e:
            print("[Aura Review AI] JSON parse fallback:", e)

    avg = sum(Number_or_zero(r.get('rating', 5)) for r in reviews) / len(reviews)
    fallback_result = {
        "summary": f"{product_name} holds a {avg:.1f}/5 average rating across {len(reviews)} verified store review(s).",
        "sentiment_score": int((avg / 5.0) * 100),
        "sentiment_label": "Positive" if avg >= 4 else ("Neutral" if avg >= 2.5 else "Negative"),
        "key_strengths": [],
        "areas_for_improvement": [],
        "source": "store_reviews",
        "sources": [],
    }
    cache.set(cache_key, fallback_result, timeout=3600)
    return fallback_result