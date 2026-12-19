import React, { useEffect, useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Bot,
  Bookmark,
  Scale,
  Star,
  ExternalLink,
  Globe,
  Truck,
  ShieldCheck,
  AlertCircle,
} from 'lucide-react';
import type { AIReviewAnalysis, AIReviewSource, Product } from '../types';
import { useCart, useWishlist, useCompare } from '../context/storeContexts';
import { analyzeProductAI, resolveMediaUrl } from '../api';
import { isSafeLinkUrl } from '../utils/safeFormat';
import { AddToCartButton } from './kokonutui/cart-button';

const productAiSummaryCache = new Map<number, AIReviewAnalysis>();

const slugifyProduct = (text: string) =>
  text.toString().toLowerCase().trim().replace(/\s+/g, '-').replace(/[^\w-]+/g, '').replace(/--+/g, '-');

interface ProductCardProps {
  product: Product;
  onRefresh?: () => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product }) => {
  const { cartItems, addToCart, updateQuantity, removeFromCart } = useCart();
  const { isSaved, toggleWishlist } = useWishlist();
  const { compareItems, addToCompare } = useCompare();

  const [aiAnalysis, setAiAnalysis] = useState<AIReviewAnalysis | null>(
    () => productAiSummaryCache.get(product.id) || null,
  );
  const [aiError, setAiError] = useState<string>('');
  const [analyzing, setAnalyzing] = useState(false);
  const fetchingLockRef = useRef(false);

  useEffect(() => {
    const clearCache = () => {
      productAiSummaryCache.delete(product.id);
    };
    window.addEventListener('catalog-updated', clearCache);
    window.addEventListener('review-submitted', clearCache);
    return () => {
      window.removeEventListener('catalog-updated', clearCache);
      window.removeEventListener('review-submitted', clearCache);
    };
  }, [product.id]);

  const currentCartQty = cartItems
    .filter((i) => i.product.id === product.id)
    .reduce((sum, i) => sum + i.quantity, 0);

  const priceNum = Number(product.cash_discount_price || product.price || 0);
  const regularNum = Number(product.regular_price || 0);
  const displayPrice = priceNum.toLocaleString();
  const discountPercent =
    regularNum > priceNum
      ? Math.round(((regularNum - priceNum) / regularNum) * 100)
      : 0;

  const handleAnalyzeClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setAiError('');
    if (aiAnalysis) {
      setAiAnalysis(null);
      return;
    }

    const cached = productAiSummaryCache.get(product.id);
    if (cached) {
      setAiAnalysis(cached);
      return;
    }

    if (fetchingLockRef.current || analyzing) return;
    fetchingLockRef.current = true;

    try {
      setAnalyzing(true);
      const data = await analyzeProductAI(product.id);
      const normalized: AIReviewAnalysis = {
        ...data,
        summary: data.summary || 'No summary available.',
        sources: Array.isArray(data.sources)
          ? data.sources.filter((s: AIReviewSource) => Boolean(s?.url) && isSafeLinkUrl(s.url))
          : [],
        search_links: Array.isArray(data.search_links)
          ? data.search_links.filter((s: AIReviewSource) => Boolean(s?.url) && isSafeLinkUrl(s.url))
          : [],
      };
      productAiSummaryCache.set(product.id, normalized);
      setAiAnalysis(normalized);
    } catch {
      setAiError('Unable to load AI review brief right now.');
    } finally {
      setAnalyzing(false);
      fetchingLockRef.current = false;
    }
  };

  const handleCompare = (e: React.MouseEvent) => {
    e.stopPropagation();
    addToCompare(product);
  };

  const handleQuantityChange = (nextQty: number) => {
    if (nextQty <= 0) {
      removeFromCart(product.id);
    } else if (currentCartQty === 0) {
      addToCart(product, nextQty);
    } else {
      updateQuantity(product.id, nextQty);
    }
  };

  const saved = isSaved(product.id);
  const inCompare = compareItems.some((i) => i.id === product.id);
  const stockDotClass =
    product.stock === 0
      ? 'bg-negative'
      : product.stock <= 5
        ? 'bg-warning'
        : 'bg-positive';
  const stockText =
    product.stock === 0
      ? 'Out of stock'
      : product.stock <= 5
        ? `${product.stock} left`
        : 'In stock';

  const safeSources = (aiAnalysis?.sources ?? []).filter((s) => isSafeLinkUrl(s.url));
  const safeSearchLinks = (aiAnalysis?.search_links ?? []).filter((s) => isSafeLinkUrl(s.url));
  const reviewCount = Array.isArray(product.reviews) ? product.reviews.length : 0;
  const imgSrc =
    resolveMediaUrl(product.image_display_url || product.image_url) ||
    '/assets/auratech-logo-mark.png';
  const productUrl = `/product/${product.id}/${slugifyProduct(product.name)}`;

  return (
    <article
      data-theme="modern"
      className="rounded-xl border border-stone-border bg-surface p-4 sm:p-5 shadow-xs hover:border-stone-border-strong transition-colors duration-150 flex flex-col h-full group"
    >
      {/* Flowbite v5 modern fixed-height product photo stage (uniform across all rows) */}
      <Link
        to={productUrl}
        className="h-48 sm:h-52 w-full shrink-0 overflow-hidden rounded-lg bg-white border border-stone-border/70 p-4 flex items-center justify-center relative focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt"
      >
        <img
          src={imgSrc}
          alt={product.name}
          loading="lazy"
          decoding="async"
          className="mx-auto h-full w-full object-contain transition-transform duration-200 group-hover:scale-[1.03]"
        />
      </Link>

      {/* Flowbite utility row: Promo/Stock badge + Icon Actions */}
      <div className="pt-4 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1.5">
          {discountPercent > 0 && product.stock > 0 ? (
            <span className="inline-flex items-center rounded-md bg-cobalt-tint px-2 py-0.5 text-[11px] font-medium font-mono tabular-nums text-cobalt border border-cobalt/20">
              Up to {discountPercent}% off
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-stone-ground px-2 py-0.5 text-[11px] font-mono text-ink-secondary border border-stone-border">
              <span className={`w-1.5 h-1.5 rounded-full ${stockDotClass}`} />
              {stockText}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleAnalyzeClick}
            disabled={analyzing}
            aria-label={aiAnalysis ? 'Hide AI review insight' : 'AI review insight'}
            title="AI review insight"
            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt ${
              aiAnalysis
                ? 'border-cobalt bg-cobalt-tint text-cobalt'
                : 'border-transparent text-ink-muted hover:bg-stone-ground hover:text-cobalt'
            } disabled:opacity-50`}
          >
            <Bot className={`w-4 h-4 ${analyzing ? 'animate-pulse text-cobalt' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleCompare}
            aria-label="Compare product"
            title="Compare specs"
            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt ${
              inCompare
                ? 'border-cobalt bg-cobalt-tint text-cobalt'
                : 'border-transparent text-ink-muted hover:bg-stone-ground hover:text-ink'
            }`}
          >
            <Scale className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toggleWishlist(product);
            }}
            aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'}
            title={saved ? 'Saved' : 'Add to favorites'}
            className={`w-9 h-9 rounded-lg border flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt ${
              saved
                ? 'border-cobalt bg-cobalt-tint text-cobalt'
                : 'border-transparent text-ink-muted hover:bg-stone-ground hover:text-ink'
            }`}
          >
            <Bookmark className={`w-4 h-4 ${saved ? 'fill-current' : ''}`} />
          </button>
        </div>
      </div>

      {/* Product Title */}
      <div className="mt-2.5 flex-1 flex flex-col">
        <div className="text-xs text-ink-muted truncate mb-0.5">
          {product.brand || product.category_name || 'AuraTech'}
        </div>

        <h3 className="text-[15px] font-semibold text-ink leading-snug line-clamp-2 min-h-[2.5rem]">
          <Link
            to={productUrl}
            className="hover:text-cobalt transition-colors focus-visible:outline-none focus-visible:underline"
          >
            {product.name}
          </Link>
        </h3>

        {/* Rating / SKU & Live Stock Datum Row */}
        <div className="mt-2 flex items-center justify-between gap-2 text-xs">
          {product.average_rating != null && product.average_rating > 0 ? (
            <div className="inline-flex items-center gap-1 font-mono tabular-nums text-ink">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span className="font-medium">{Number(product.average_rating).toFixed(1)}</span>
              {reviewCount > 0 && (
                <span className="text-ink-muted">({reviewCount})</span>
              )}
            </div>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-ink-secondary font-mono text-[11px]">
              <span className={`w-1.5 h-1.5 rounded-full ${stockDotClass}`} />
              {stockText}
            </span>
          )}
          <span className="text-[11px] font-mono text-ink-muted truncate">
            {product.product_code || `AT-${product.id}`}
          </span>
        </div>

        {/* Flowbite Compact 2-Item Feature Strip */}
        <ul className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-ink-muted">
          <li className="inline-flex items-center gap-1.5">
            <Truck className="w-3.5 h-3.5 shrink-0 text-ink-secondary" />
            <span>{priceNum >= 5000 ? 'Free delivery' : 'Fast delivery'}</span>
          </li>
          <li className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-ink-secondary" />
            <span>Brand warranty</span>
          </li>
        </ul>

        {aiError && (
          <div
            role="alert"
            onClick={(e) => e.stopPropagation()}
            className="mt-3 px-2.5 py-2 rounded-lg bg-negative-tint border border-negative/25 text-xs text-negative flex items-center gap-1.5"
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
            <span>{aiError}</span>
          </div>
        )}

        {aiAnalysis && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-3 p-3 bg-cobalt-tint border border-cobalt/20 rounded-lg text-xs text-ink leading-relaxed space-y-2"
          >
            <div className="font-medium flex items-center justify-between gap-2 text-cobalt">
              <span className="inline-flex items-center gap-1.5">
                {aiAnalysis.source === 'web_community' || aiAnalysis.source === 'ai_overview' ? (
                  <Globe className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Bot className="w-3.5 h-3.5 shrink-0" />
                )}
                {aiAnalysis.source === 'web_community'
                  ? 'Web consensus'
                  : aiAnalysis.source === 'ai_overview'
                    ? 'AI general overview'
                    : aiAnalysis.source === 'none'
                      ? 'No reviews found'
                      : 'AI review brief'}
              </span>
              {aiAnalysis.sentiment_label && (
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface/90 text-ink-secondary border border-stone-border shrink-0">
                  {aiAnalysis.sentiment_label}
                </span>
              )}
            </div>
            <p className="text-ink-secondary">{aiAnalysis.summary}</p>
            {safeSources.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {safeSources.slice(0, 3).map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface border border-stone-border text-[11px] text-cobalt hover:border-cobalt transition-colors max-w-full"
                  >
                    <span className="truncate max-w-[140px]">{src.title}</span>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                  </a>
                ))}
              </div>
            )}
            {safeSources.length === 0 && safeSearchLinks.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[10px] text-ink-muted">Explore:</span>
                {safeSearchLinks.map((src) => (
                  <a
                    key={src.url}
                    href={src.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface border border-stone-border text-[11px] text-cobalt hover:border-cobalt transition-colors"
                  >
                    <span>{src.title}</span>
                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                  </a>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Flowbite Bottom Price + Add To Cart Row */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="mt-4 pt-3.5 border-t border-stone-border flex items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <span className="text-lg font-mono tabular-nums font-bold text-ink block leading-tight">
              ৳{displayPrice}
            </span>
            {regularNum > priceNum && (
              <span className="text-xs font-mono tabular-nums text-ink-muted line-through">
                ৳{regularNum.toLocaleString()}
              </span>
            )}
          </div>

          <AddToCartButton
            quantity={currentCartQty}
            max={Math.max(0, Math.min(10, product.stock))}
            disabled={product.stock <= 0}
            label="Add"
            name={product.name}
            onQuantityChange={handleQuantityChange}
          />
        </div>
      </div>
    </article>
  );
};
