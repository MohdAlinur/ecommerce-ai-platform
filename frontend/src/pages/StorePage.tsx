import React, { useState, useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ProductCard } from '../components/ProductCard';
import { fetchProducts, fetchCategories, fetchStoreHighlights, resolveMediaUrl } from '../api';
import type { Product, Category, StoreHighlights } from '../types';
import { useCart } from '../context/storeContexts';
import {
  Search, X, Check, SlidersHorizontal, ArrowUpDown,
  ShieldCheck, Truck, RotateCcw, ArrowRight, Bot, Calculator
} from 'lucide-react';
import FlowField from '../components/kokonutui/flow-field';
import DynamicText from '../components/kokonutui/dynamic-text';
import AmountPad from '../components/kokonutui/amount-pad';
import { AddToCartButton } from '../components/kokonutui/cart-button';
import { PriceRangeCard } from '../components/range-selection-slider';
import { ContinuousPagination } from '../components/continuous-pagination';
import { LabeledProgressIndicator } from '../components/labeled-progress-indicator';
import { paginateItems } from '../utils/kokonutAdapters';

const CATALOG_PAGE_SIZE = 12;
const slugifyName = (text: string) =>
  text.toString().toLowerCase().trim().replace(/\s+/g, '-').replace(/[^\w-]+/g, '').replace(/--+/g, '-');
const HERO_DYNAMIC_WORDS = [
  'Verified hardware',
  'Live BDT stock',
  'Official warranty',
  '0% EMI ready',
];

interface StorePageProps {
  onProductSelect: (p: Product) => void;
}

export const StorePage: React.FC<StorePageProps> = ({ onProductSelect }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { cartItems, addToCart, updateQuantity, removeFromCart } = useCart();

  const categoryQuery = searchParams.get('category');
  const searchQuery = searchParams.get('search');
  const viewAllQuery = searchParams.get('view') === 'all';

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [highlights, setHighlights] = useState<StoreHighlights | null>(null);
  const [loading, setLoading] = useState(true);
  const [localSearch, setLocalSearch] = useState(searchQuery || '');

  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc' | 'rating'>('newest');
  const [currentPage, setCurrentPage] = useState(1);
  const [showBudgetPad, setShowBudgetPad] = useState(false);
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  const activeFilterCount =
    (minPrice ? 1 : 0) +
    (maxPrice ? 1 : 0) +
    (inStockOnly ? 1 : 0) +
    selectedBrands.length;

  const routeKey = `${categoryQuery || ''}|${searchQuery || ''}|${viewAllQuery ? '1' : '0'}`;
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  if (prevRouteKey !== routeKey) {
    setPrevRouteKey(routeKey);
    setMinPrice('');
    setMaxPrice('');
    setInStockOnly(false);
    setSelectedBrands([]);
    setLocalSearch(searchQuery || '');
    setCurrentPage(1);
  }

  useEffect(() => {
    let cancelled = false;
    const loadData = async () => {
      try {
        const [prods, cats, storeStats] = await Promise.all([
          fetchProducts(categoryQuery || undefined, searchQuery || undefined) as Promise<Product[]>,
          fetchCategories() as Promise<Category[]>,
          fetchStoreHighlights().catch(() => null) as Promise<StoreHighlights | null>
        ]);
        if (cancelled) return;
        setProducts(prods);
        setCategories(cats);
        if (storeStats) setHighlights(storeStats);
      } catch (error) {
        console.error('Failed to load store data', error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadData();
    return () => { cancelled = true; };
  }, [categoryQuery, searchQuery]);

  const handleLocalSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (categoryQuery) params.set('category', categoryQuery);
    if (localSearch.trim()) {
      params.set('search', localSearch.trim());
    } else {
      params.set('view', 'all');
    }
    setSearchParams(params);
  };

  const setCategory = (slug: string | null) => {
    const params = new URLSearchParams();
    if (slug) {
      params.set('category', slug);
      if (searchQuery) params.set('search', searchQuery);
    } else {
      params.set('view', 'all');
    }
    setSearchParams(params);
  };

  const toggleBrand = (brand: string) => {
    setCurrentPage(1);
    setSelectedBrands(prev => (prev.includes(brand) ? prev.filter(b => b !== brand) : [...prev, brand]));
  };

  const availableBrands = useMemo(
    () =>
      Array.from(
        new Set(
          products
            .map(p => p.brand)
            .filter((b): b is string => Boolean(b) && String(b).trim() !== '')
        )
      ).sort(),
    [products]
  );

  const featuredProducts = useMemo(() => {
    const inStock = products.filter(p => p.stock > 0);
    const source = inStock.length > 0 ? inStock : products;
    const explicitFeatured = source.filter(p => p.is_featured);

    if (explicitFeatured.length >= 8) {
      return explicitFeatured.slice(0, 8);
    }

    const remaining = source
      .filter(p => !p.is_featured)
      .sort((a, b) => Number(b.average_rating || 0) - Number(a.average_rating || 0));

    return [...explicitFeatured, ...remaining].slice(0, 8);
  }, [products]);

  const newlyAddedProducts = useMemo(() => {
    return [...products]
      .sort((a, b) => {
        if (a.created_at && b.created_at) {
          return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        }
        return b.id - a.id;
      })
      .slice(0, 8);
  }, [products]);

  const discountedProducts = useMemo(() => {
    return products
      .filter(p => {
        const sell = Number(p.cash_discount_price || p.price || 0);
        const reg = Number(p.regular_price || 0);
        return reg > sell && sell > 0;
      })
      .sort((a, b) => {
        const sellA = Number(a.cash_discount_price || a.price || 0);
        const regA = Number(a.regular_price || 0);
        const pctA = regA > 0 ? (regA - sellA) / regA : 0;

        const sellB = Number(b.cash_discount_price || b.price || 0);
        const regB = Number(b.regular_price || 0);
        const pctB = regB > 0 ? (regB - sellB) / regB : 0;

        return pctB - pctA;
      })
      .slice(0, 8);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const list = products.filter(p => {
      const price = Number(p.cash_discount_price || p.price || 0);
      if (minPrice && price < Number(minPrice)) return false;
      if (maxPrice && price > Number(maxPrice)) return false;
      if (inStockOnly && p.stock <= 0) return false;
      if (selectedBrands.length > 0 && (!p.brand || !selectedBrands.includes(p.brand))) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      const priceA = Number(a.cash_discount_price || a.price || 0);
      const priceB = Number(b.cash_discount_price || b.price || 0);
      if (sortBy === 'price_asc') return priceA - priceB;
      if (sortBy === 'price_desc') return priceB - priceA;
      if (sortBy === 'rating') return Number(b.average_rating || 0) - Number(a.average_rating || 0);
      return b.id - a.id;
    });
  }, [products, minPrice, maxPrice, inStockOnly, selectedBrands, sortBy]);

  const isDefaultHomeView = !categoryQuery && !searchQuery && !viewAllQuery;
  const heroProduct = featuredProducts[0] || products[0] || null;
  const heroPrice = heroProduct ? Number(heroProduct.cash_discount_price || heroProduct.price || 0) : 0;
  const heroRegular = heroProduct ? Number(heroProduct.regular_price || heroPrice) : 0;
  const heroEmi = heroPrice > 0 ? Math.ceil(heroPrice / 12) : 0;
  const inStockCount = highlights?.in_stock_products ?? products.filter(p => p.stock > 0).length;
  const heroCartQty = heroProduct
    ? (cartItems.find(i => i.product.id === heroProduct.id)?.quantity ?? 0)
    : 0;

  const catalogMaxPrice = useMemo(() => {
    const highest = products.reduce(
      (maxVal, p) => Math.max(maxVal, Number(p.cash_discount_price || p.price || 0)),
      0,
    );
    return Math.max(50000, Math.ceil(highest / 5000) * 5000);
  }, [products]);

  const paginatedCatalog = useMemo(
    () => paginateItems(filteredProducts, currentPage, CATALOG_PAGE_SIZE),
    [filteredProducts, currentPage],
  );

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-10 font-sans w-full animate-hw-enter">
      {/* ASYMMETRIC HARDWARE INDEX HERO */}
      {isDefaultHomeView && (
        <section className="bg-surface rounded-[16px] border border-stone-border overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            {/* Editorial thesis + live catalog datum over FlowField */}
            <FlowField
              density={0.45}
              speed={0.65}
              className="relative inset-auto lg:col-span-7 min-h-0 h-auto w-full text-cobalt/25 dark:text-cobalt/35 bg-surface"
            >
              <div className="relative z-10 p-5 sm:p-10 lg:p-12 flex flex-col justify-between gap-7 h-full">
                <div className="space-y-3.5 max-w-xl">
                  <div className="inline-flex items-center overflow-visible px-3 py-1.5 rounded-full bg-cobalt-tint border border-cobalt/20 text-cobalt text-xs font-medium leading-[1.2]">
                    <DynamicText mode="morph" words={HERO_DYNAMIC_WORDS} interval={2400} />
                  </div>
                  <h1 className="text-[32px] sm:text-[46px] font-medium text-ink tracking-[-0.03em] leading-[1.06]">
                    Verified hardware specs and BDT pricing across Bangladesh
                  </h1>
                  <p className="text-sm sm:text-base text-ink-secondary leading-relaxed max-w-[48ch]">
                    Compare smartphones, laptops, and audio gear with live stock counts, 12-month 0% EMI figures, and instant spec summaries.
                  </p>
                  <div className="pt-1 flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setCategory(null)}
                      className="h-11 px-5 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-sm font-medium transition-colors inline-flex items-center gap-2 active:scale-[0.98]"
                    >
                      Browse catalog <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => window.dispatchEvent(new CustomEvent('open-ai-assistant'))}
                      className="h-11 px-5 bg-stone-ground hover:bg-stone-raised border border-stone-border text-ink rounded-[8px] text-sm font-medium transition-colors inline-flex items-center gap-2"
                    >
                      <Bot className="w-4 h-4 text-ink-secondary" /> Ask Aura AI
                    </button>
                  </div>
                </div>

                {/* Verified store metrics + service terms */}
                <div className="pt-5 border-t border-stone-border space-y-4">
                  <div className="grid grid-cols-3 gap-3 sm:gap-6">
                    <div className="min-w-0">
                      <div className="text-lg sm:text-[26px] font-mono tabular-nums font-medium text-ink leading-none">
                        {inStockCount}
                      </div>
                      <div className="text-[11px] sm:text-xs text-ink-muted mt-1.5">Models in stock</div>
                    </div>
                    <div className="border-l border-stone-border pl-3 sm:pl-6 min-w-0">
                      <div className="text-lg sm:text-[26px] font-mono tabular-nums font-medium text-ink leading-none">
                        {categories.length}
                      </div>
                      <div className="text-[11px] sm:text-xs text-ink-muted mt-1.5">Categories</div>
                    </div>
                    <div className="border-l border-stone-border pl-3 sm:pl-6 min-w-0">
                      <div className="text-lg sm:text-[26px] font-mono tabular-nums font-medium text-ink leading-none truncate">
                        ৳5,000+
                      </div>
                      <div className="text-[11px] sm:text-xs text-ink-muted mt-1.5">Free delivery</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-ink-secondary">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-ink-muted" /> Official brand warranty
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-ink-muted" /> Nationwide courier
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <RotateCcw className="w-4 h-4 text-ink-muted" /> 7-day defect replacement
                    </span>
                  </div>
                </div>
              </div>
            </FlowField>

            {/* Right: Live Flagship Hardware Plate */}
            <div className="lg:col-span-5 bg-stone-ground border-t lg:border-t-0 lg:border-l border-stone-border p-6 sm:p-8 flex flex-col justify-between">
              {heroProduct ? (
                <div className="bg-surface rounded-[12px] border border-stone-border overflow-hidden flex flex-col h-full">
                  <Link
                    to={`/product/${heroProduct.id}/${slugifyName(heroProduct.name)}`}
                    className="p-6 h-56 sm:h-64 bg-white flex items-center justify-center border-b border-stone-border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cobalt"
                  >
                    <img
                      src={resolveMediaUrl(heroProduct.image_display_url || heroProduct.image_url) || '/assets/auratech-logo-mark.png'}
                      alt={heroProduct.name}
                      fetchPriority="high"
                      decoding="async"
                      className="max-h-full max-w-full object-contain"
                    />
                  </Link>

                  {/* Signature 1px hardware datum strip */}
                  <div className="px-4 py-2 bg-stone-ground border-b border-stone-border flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-ink-muted truncate">
                      {heroProduct.product_code || `SKU-${heroProduct.id}`}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-ink">
                      <span className={`w-1.5 h-1.5 rounded-full ${heroProduct.stock === 0 ? 'bg-negative' : heroProduct.stock <= 5 ? 'bg-warning' : 'bg-positive'}`} />
                      {heroProduct.stock > 0 ? `${heroProduct.stock} ready to ship` : 'Out of stock'}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <div className="text-xs text-ink-muted mb-1">
                        {heroProduct.brand || heroProduct.category_name}
                      </div>
                      <h2 className="text-lg font-medium text-ink leading-snug line-clamp-2">
                        <Link
                          to={`/product/${heroProduct.id}/${slugifyName(heroProduct.name)}`}
                          className="hover:text-cobalt transition-colors focus-visible:outline-none focus-visible:underline"
                        >
                          {heroProduct.name}
                        </Link>
                      </h2>
                      {Array.isArray(heroProduct.key_features) && heroProduct.key_features.length > 0 && (
                        <ul className="mt-3 space-y-1 text-xs text-ink-secondary">
                          {heroProduct.key_features.slice(0, 2).map((feat, i) => (
                            <li key={i} className="line-clamp-1 flex gap-2">
                              <span className="text-stone-border-strong">-</span>
                              <span>{typeof feat === 'string' ? feat : JSON.stringify(feat)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="pt-3.5 border-t border-stone-border flex items-end justify-between gap-3">
                      <div>
                        <div className="text-xl font-mono tabular-nums font-semibold text-ink leading-none">
                          ৳{heroPrice.toLocaleString()}
                        </div>
                        <div className="text-xs font-mono tabular-nums text-ink-muted mt-1">
                          {heroRegular > heroPrice ? (
                            <span className="line-through mr-2">৳{heroRegular.toLocaleString()}</span>
                          ) : null}
                          <span>EMI ৳{heroEmi.toLocaleString()}/mo</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onProductSelect(heroProduct)}
                          className="h-9 px-3 bg-stone-ground hover:bg-stone-raised border border-stone-border rounded-[8px] text-xs font-medium text-ink transition-colors"
                        >
                          Specs
                        </button>
                        <AddToCartButton
                          quantity={heroCartQty}
                          max={Math.max(0, Math.min(10, heroProduct.stock))}
                          disabled={heroProduct.stock <= 0}
                          name={heroProduct.name}
                          onQuantityChange={(next) => {
                            if (next <= 0) removeFromCart(heroProduct.id);
                            else if (heroCartQty === 0) addToCart(heroProduct, next);
                            else updateQuantity(heroProduct.id, next);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="bg-surface rounded-[12px] border border-stone-border p-8 flex flex-col items-center justify-center text-center h-full min-h-[280px]">
                  <p className="text-sm font-medium text-ink">No catalog items published yet</p>
                  <p className="text-xs text-ink-muted mt-1 max-w-xs">
                    Sign in to the Admin Console to add categories and products to the live index.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* CLEAN FLOWBITE CATALOG TOOLBAR (no duplicate desktop category rail) */}
      <div className="flex flex-col gap-3 w-full">
        {/* Mobile-only compact category pills (desktop already has sticky CategoryNavBar) */}
        <div className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          <button
            type="button"
            onClick={() => setSearchParams({})}
            className={`h-10 px-3.5 rounded-[8px] text-xs font-medium whitespace-nowrap transition-colors border ${
              isDefaultHomeView
                ? 'bg-primary border-primary text-primary-foreground'
                : 'bg-surface border-stone-border hover:border-stone-border-strong text-ink-secondary hover:text-ink'
            }`}
          >
            Highlights
          </button>
          <button
            type="button"
            onClick={() => setCategory(null)}
            className={`h-10 px-3.5 rounded-[8px] text-xs font-medium whitespace-nowrap transition-colors border ${
              viewAllQuery
                ? 'bg-primary border-primary text-primary-foreground'
                : 'bg-surface border-stone-border hover:border-stone-border-strong text-ink-secondary hover:text-ink'
            }`}
          >
            All <span className="font-mono tabular-nums ml-1 opacity-75">{products.length}</span>
          </button>
          {categories.map(c => (
            <button
              type="button"
              key={c.id}
              onClick={() => setCategory(c.slug)}
              className={`h-10 px-3.5 rounded-[8px] text-xs font-medium whitespace-nowrap transition-colors border ${
                categoryQuery === c.slug
                  ? 'bg-primary border-primary text-primary-foreground'
                  : 'bg-surface border-stone-border hover:border-stone-border-strong text-ink-secondary hover:text-ink'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        {/* Unified Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="hidden md:flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSearchParams({})}
              className={`h-9 px-3.5 rounded-[8px] text-xs font-medium transition-colors border ${
                isDefaultHomeView
                  ? 'bg-primary border-primary text-primary-foreground'
                  : 'bg-surface border-stone-border hover:border-stone-border-strong text-ink-secondary hover:text-ink'
              }`}
            >
              Highlights
            </button>
            <button
              type="button"
              onClick={() => setCategory(null)}
              className={`h-9 px-3.5 rounded-[8px] text-xs font-medium transition-colors border ${
                viewAllQuery
                  ? 'bg-primary border-primary text-primary-foreground'
                  : 'bg-surface border-stone-border hover:border-stone-border-strong text-ink-secondary hover:text-ink'
              }`}
            >
              All products <span className="font-mono tabular-nums ml-1 opacity-80">{products.length}</span>
            </button>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            {!isDefaultHomeView && (
              <button
                type="button"
                onClick={() => setShowMobileFilters((v) => !v)}
                className="lg:hidden h-10 px-3 bg-surface border border-stone-border hover:border-cobalt rounded-[8px] text-xs font-medium text-ink inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-cobalt" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="font-mono tabular-nums text-[11px] bg-primary text-primary-foreground px-1.5 py-0.5 rounded-[4px] leading-none">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            )}

            {!isDefaultHomeView && (
              <div className="relative flex items-center bg-surface border border-stone-border rounded-[8px] px-3 h-10 md:h-9 shrink-0">
                <ArrowUpDown className="w-3.5 h-3.5 text-ink-muted mr-2 shrink-0" />
                <select
                  value={sortBy}
                  onChange={e => {
                    setSortBy(e.target.value as 'newest' | 'price_asc' | 'price_desc' | 'rating');
                    setCurrentPage(1);
                  }}
                  aria-label="Sort products"
                  className="text-xs font-medium text-ink bg-surface focus:outline-none pr-1 cursor-pointer"
                >
                  <option value="newest">Newest</option>
                  <option value="price_asc">Price: low to high</option>
                  <option value="price_desc">Price: high to low</option>
                  <option value="rating">Highest rated</option>
                </select>
              </div>
            )}

            <form onSubmit={handleLocalSearchSubmit} className="relative flex-1 md:w-64">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                placeholder="Filter catalog"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                className="w-full h-10 md:h-9 pl-8 pr-3 bg-surface border border-stone-border rounded-[8px] text-base sm:text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-cobalt transition-colors"
              />
            </form>
          </div>
        </div>
      </div>

      {/* LOADING STATE */}
      {loading ? (
        <div className="py-24 flex flex-col items-center justify-center w-full">
          <LabeledProgressIndicator
            labels={['Loading hardware catalog...', 'Syncing live stock...', 'Preparing BDT pricing...']}
            progress="72%"
          />
        </div>
      ) : isDefaultHomeView ? (
        <div className="space-y-12">
          {/* 1. FEATURED HARDWARE */}
          {featuredProducts.length > 0 && (
            <section className="space-y-5">
              <div className="flex items-baseline justify-between border-b border-stone-border pb-3">
                <h2 className="text-2xl font-medium text-ink tracking-[-0.02em]">Featured hardware</h2>
                <button
                  onClick={() => setCategory(null)}
                  className="text-xs font-medium text-ink-secondary hover:text-cobalt inline-flex items-center gap-1 transition-colors"
                >
                  View all <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                {featuredProducts.map(product => (
                  <div key={product.id} className="h-full">
                    <ProductCard product={product} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 2. NEW ARRIVALS */}
          {newlyAddedProducts.length > 0 && (
            <section className="space-y-5">
              <div className="flex items-baseline justify-between border-b border-stone-border pb-3">
                <h2 className="text-2xl font-medium text-ink tracking-[-0.02em]">New arrivals</h2>
                <button
                  onClick={() => {
                    setSortBy('newest');
                    setCategory(null);
                  }}
                  className="text-xs font-medium text-ink-secondary hover:text-cobalt inline-flex items-center gap-1 transition-colors"
                >
                  See all arrivals <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                {newlyAddedProducts.map(product => (
                  <div key={product.id} className="h-full">
                    <ProductCard product={product} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 3. PRICE DROPS */}
          {discountedProducts.length > 0 && (
            <section className="space-y-5">
              <div className="flex items-baseline justify-between border-b border-stone-border pb-3">
                <h2 className="text-2xl font-medium text-ink tracking-[-0.02em]">Price drops</h2>
                <button
                  onClick={() => setCategory(null)}
                  className="text-xs font-medium text-ink-secondary hover:text-cobalt inline-flex items-center gap-1 transition-colors"
                >
                  Browse all deals <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                {discountedProducts.map(product => (
                  <div key={product.id} className="h-full">
                    <ProductCard product={product} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* FULL CATALOG FOOTER STRIP */}
          {products.length > 0 && (
            <section className="bg-surface rounded-[12px] border border-stone-border p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="text-lg font-medium text-ink">Browse the complete inventory</h3>
                <p className="text-sm text-ink-secondary">
                  Filter all <span className="font-mono tabular-nums text-ink">{products.length}</span> listed models by price range, brand, and live stock status.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCategory(null)}
                className="h-10 px-5 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-sm font-medium transition-colors inline-flex items-center gap-2 shrink-0"
              >
                Open full catalog <ArrowRight className="w-4 h-4" />
              </button>
            </section>
          )}
        </div>
      ) : (
        /* FULL CATALOG VIEW WITH SIDEBAR FILTERS */
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-secondary bg-surface px-4 py-3 rounded-[10px] border border-stone-border">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-ink-muted">Active view:</span>
              {viewAllQuery && <span className="px-2.5 py-1 bg-stone-ground border border-stone-border rounded-[6px] font-medium text-ink">Full catalog</span>}
              {categoryQuery && (
                <span className="px-2.5 py-1 bg-stone-ground border border-stone-border rounded-[6px] font-medium text-ink">
                  {categories.find(c => c.slug === categoryQuery)?.name || categoryQuery}
                </span>
              )}
              {searchQuery && (
                <span className="px-2.5 py-1 bg-cobalt-tint text-cobalt border border-cobalt/20 rounded-[6px] font-medium">
                  "{searchQuery}"
                </span>
              )}
              {selectedBrands.map(b => (
                <span key={b} className="px-2.5 py-1 bg-primary text-primary-foreground rounded-[6px] font-medium">{b}</span>
              ))}
              {inStockOnly && (
                <span className="px-2.5 py-1 bg-positive-tint text-positive border border-positive/20 rounded-[6px] font-medium">
                  In stock only
                </span>
              )}
              <span className="font-mono tabular-nums text-ink-muted ml-1">({filteredProducts.length} items)</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setLocalSearch('');
                setMinPrice('');
                setMaxPrice('');
                setInStockOnly(false);
                setSelectedBrands([]);
                setCurrentPage(1);
                setSearchParams({});
              }}
              className="text-ink-secondary hover:text-ink px-2.5 py-1 rounded-[6px] border border-stone-border hover:border-stone-border-strong transition-colors inline-flex items-center gap-1.5 font-medium"
            >
              <X className="w-3.5 h-3.5" /> Reset to highlights
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start w-full">
            {/* Left Filter Sidebar (collapsible on < lg for clean mobile browsing) */}
            <aside className={`${showMobileFilters ? 'block' : 'hidden'} lg:block lg:col-span-1 lg:sticky lg:top-28 space-y-4`}>
              <div className="bg-surface p-5 rounded-[12px] border border-stone-border space-y-5">
                <div className="flex items-center justify-between border-b border-stone-border pb-3">
                  <h3 className="font-medium text-sm text-ink flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-ink-muted" /> Filters
                  </h3>
                  {(minPrice || maxPrice || inStockOnly || selectedBrands.length > 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setMinPrice('');
                        setMaxPrice('');
                        setInStockOnly(false);
                        setSelectedBrands([]);
                        setCurrentPage(1);
                      }}
                      className="text-xs font-medium text-cobalt hover:underline"
                    >
                      Clear all
                    </button>
                  )}
                </div>

                <PriceRangeCard
                  min={0}
                  max={catalogMaxPrice}
                  step={1000}
                  prefix="৳"
                  defaultRange={[
                    minPrice ? Number(minPrice) : 0,
                    maxPrice ? Number(maxPrice) : catalogMaxPrice,
                  ]}
                  onApply={([lo, hi]) => {
                    setMinPrice(lo > 0 ? String(lo) : '');
                    setMaxPrice(hi < catalogMaxPrice ? String(hi) : '');
                    setCurrentPage(1);
                  }}
                  onCancel={() => {
                    setMinPrice('');
                    setMaxPrice('');
                    setCurrentPage(1);
                  }}
                />

                <div>
                  <button
                    type="button"
                    onClick={() => setShowBudgetPad(v => !v)}
                    className="w-full h-9 px-3 rounded-[8px] border border-stone-border bg-stone-ground hover:border-cobalt text-xs font-medium text-ink inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Calculator className="w-3.5 h-3.5 text-cobalt" />
                    {showBudgetPad ? 'Hide quick budget pad' : 'Set max budget (BDT)'}
                  </button>
                  {showBudgetPad && (
                    <div className="mt-3">
                      <AmountPad
                        recipient={{ name: 'Max budget', handle: 'BDT cap' }}
                        headerLabel="Quick filter"
                        subtitle="Tap a preset or type your BDT limit"
                        actionLabel="Filter under"
                        doneLabel="Filtered under"
                        currency="৳"
                        max={catalogMaxPrice}
                        presets={[15000, 50000, 120000]}
                        onSend={(amt) => {
                          setMinPrice('');
                          setMaxPrice(String(amt));
                          setCurrentPage(1);
                        }}
                        className="max-w-none p-4"
                      />
                    </div>
                  )}
                </div>

                <div className="pt-4 border-t border-stone-border">
                  <label className="flex items-center gap-2.5 cursor-pointer group">
                    <span className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors ${inStockOnly ? 'bg-primary border-primary text-primary-foreground' : 'bg-stone-ground border-stone-border-strong group-hover:border-ink'}`}>
                      {inStockOnly && <Check className="w-3 h-3" />}
                    </span>
                    <span className="text-xs font-medium text-ink">In stock only</span>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={inStockOnly}
                      onChange={() => {
                        setInStockOnly(!inStockOnly);
                        setCurrentPage(1);
                      }}
                    />
                  </label>
                </div>

                {availableBrands.length > 0 && (
                  <div className="pt-4 border-t border-stone-border">
                    <h4 className="font-medium text-xs text-ink-secondary mb-3">Brands</h4>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1 custom-scrollbar">
                      {availableBrands.map((brand, idx) => {
                        const checked = selectedBrands.includes(brand);
                        return (
                          <label key={idx} className="flex items-center gap-2.5 cursor-pointer group">
                            <span className={`w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors ${checked ? 'bg-primary border-primary text-primary-foreground' : 'bg-stone-ground border-stone-border-strong group-hover:border-ink'}`}>
                              {checked && <Check className="w-3 h-3" />}
                            </span>
                            <span className="text-xs text-ink-secondary group-hover:text-ink truncate">{brand}</span>
                            <input type="checkbox" className="sr-only" checked={checked} onChange={() => toggleBrand(brand)} />
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </aside>

            {/* Right Product Grid + Pagination */}
            <div className="lg:col-span-3 w-full space-y-6">
              {paginatedCatalog.items.length > 0 ? (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5 w-full">
                    {paginatedCatalog.items.map(product => (
                      <div key={product.id} className="h-full w-full">
                        <ProductCard product={product} />
                      </div>
                    ))}
                  </div>
                  {paginatedCatalog.totalPages > 1 && (
                    <div className="pt-4 flex justify-center">
                      <ContinuousPagination
                        totalPages={paginatedCatalog.totalPages}
                        page={paginatedCatalog.currentPage}
                        onPageChange={(nextPage) => {
                          setCurrentPage(nextPage);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                      />
                    </div>
                  )}
                </>
              ) : (
                <div className="py-20 flex flex-col items-center justify-center text-center bg-surface rounded-[12px] border border-stone-border w-full p-6">
                  <Search className="w-8 h-8 text-stone-border-strong mb-3" />
                  <h3 className="text-base font-medium text-ink mb-1">No matching products</h3>
                  <p className="text-xs text-ink-secondary mb-5 max-w-sm">
                    Adjust your price range, clear brand filters, or search another keyword.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMinPrice('');
                      setMaxPrice('');
                      setInStockOnly(false);
                      setSelectedBrands([]);
                      setCurrentPage(1);
                      setSearchParams({ view: 'all' });
                    }}
                    className="h-9 px-4 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-xs font-medium transition-colors"
                  >
                    Reset filters
                  </button>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
