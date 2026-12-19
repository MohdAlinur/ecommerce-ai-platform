import React, { useEffect, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Star, Truck, CheckCircle, ChevronDown, ChevronRight,
  User as UserIcon, Send, Scale, Bookmark, Search, ChevronLeft, Bot, ShieldCheck,
  Cpu, FileText, MessageSquare, Globe, ExternalLink
} from 'lucide-react';
import api, { analyzeProductAI, fetchProducts, getApiErrorMessage, resolveMediaUrl, submitReview } from '../api';
import type { Product, AIReviewAnalysis, ProductVariant, SpecAttribute, SpecGroup, Review } from '../types';
import { useCart, useWishlist, useCompare } from '../context/storeContexts';
import { formatProductDescription, isSafeLinkUrl } from '../utils/safeFormat';
import { buildAiReasoningSteps } from '../utils/kokonutAdapters';
import ScrollIndex from '../components/kokonutui/scroll-index';
import SmoothTab, { type SwipeTabItem } from '../components/kokonutui/smooth-tab';
import HelpfulRating from '../components/kokonutui/helpful-rating';
import ParticleButton from '../components/kokonutui/particle-button';
import AIReasoning from '../components/kokonutui/ai-reasoning';
import PopStepper from '../components/pop-stepper';
import { LabeledProgressIndicator } from '../components/labeled-progress-indicator';

interface ProductDetailProps {
  productId?: number | string;
}

export const ProductDetail: React.FC<ProductDetailProps> = ({ productId }) => {
  const params = useParams<{ id: string }>();
  const activeId = productId || params.id;

  const { addToCart, openCart } = useCart();
  const { isSaved, toggleWishlist } = useWishlist();
  const { addToCompare } = useCompare();

  const [product, setProduct] = useState<Product | null>(null);
  const [similarProducts, setSimilarProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedImage, setSelectedImage] = useState<string>('');
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [zoomStyle, setZoomStyle] = useState({});

  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'emi'>('cash');
  const [quantity, setQuantity] = useState(1);
  const [expandedSpec, setExpandedSpec] = useState<number | null>(0);

  const [aiAnalysis, setAiAnalysis] = useState<AIReviewAnalysis | null>(null);
  const [analyzingAi, setAnalyzingAi] = useState(false);

  const [showReviewForm, setShowReviewForm] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [reviewerName, setReviewerName] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  const [reloadTick, setReloadTick] = useState(0);
  const [detailTab, setDetailTab] = useState('specs');
  const activeProductIdRef = useRef<number | string | undefined>(activeId);
  const [prevActiveId, setPrevActiveId] = useState(activeId);

  if (prevActiveId !== activeId) {
    setPrevActiveId(activeId);
    setAiAnalysis(null);
    setAnalyzingAi(false);
    setQuantity(1);
    setExpandedSpec(0);
    setShowReviewForm(false);
    setSelectedVariants({});
  }

  useEffect(() => {
    activeProductIdRef.current = activeId;
    if (!activeId) return;
    let cancelled = false;
    const fetchDetail = async () => {
      try {
        const res = await api.get<Product>(`/products/${activeId}/`);
        if (cancelled) return;
        const prod = res.data;
        setProduct(prod);

        setSelectedImage(resolveMediaUrl(prod.image_display_url || prod.image_url) || '/assets/auratech-logo-mark.png');
        const initialVariants: Record<string, string> = {};
        if (prod.variants && Array.isArray(prod.variants)) {
          prod.variants.forEach((v: ProductVariant) => {
            if (v.options && v.options.length > 0) {
              initialVariants[v.name] = v.options[0];
            }
          });
        }
        setSelectedVariants(initialVariants);

        const allProds = (await fetchProducts()) as Product[];
        if (cancelled) return;
        setSimilarProducts(allProds.filter((p: Product) => p.id !== Number(activeId)).slice(0, 8));
        setError(null);
      } catch {
        if (!cancelled) setError('Product not found');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchDetail();
    return () => { cancelled = true; };
  }, [activeId, reloadTick]);

  const handleAddToBag = () => {
    if (!product) return;
    addToCart(product, quantity, selectedVariants);
    openCart();
  };

  const handleAddBundle = () => {
    if (!product || similarProducts.length === 0) return;
    addToCart(product, 1, selectedVariants);
    addToCart(similarProducts[0], 1);
    openCart();
  };

  const handleRunAiAnalysis = async () => {
    if (!product) return;
    const requestedId = product.id;
    setAnalyzingAi(true);
    try {
      const res = await analyzeProductAI(requestedId);
      if (Number(activeProductIdRef.current) !== requestedId) return;
      setAiAnalysis(res);
    } catch {
      if (Number(activeProductIdRef.current) === requestedId) {
        alert('Unable to run AI review analysis right now.');
      }
    } finally {
      if (Number(activeProductIdRef.current) === requestedId) {
        setAnalyzingAi(false);
      }
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || !reviewerName.trim()) {
      alert('Fill in your name and comment to submit a review.');
      return;
    }
    setSubmittingReview(true);
    try {
      await submitReview({
        product: product?.id,
        user_name: reviewerName,
        rating: newRating,
        comment: newComment
      });
      setNewComment('');
      setReviewerName('');
      setShowReviewForm(false);
      setReloadTick(t => t + 1);
      window.dispatchEvent(new CustomEvent('review-submitted'));
    } catch (err: unknown) {
      alert(getApiErrorMessage(err, 'Sign in to submit a product review.'));
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLImageElement>) => {
    const { left, top, width, height } = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - left) / width) * 100;
    const y = ((e.clientY - top) / height) * 100;
    setZoomStyle({ transformOrigin: `${x}% ${y}%`, transform: 'scale(2)' });
  };

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6">
        <LabeledProgressIndicator
          labels={['Loading specifications...', 'Checking live stock...', 'Preparing warranty terms...']}
          progress="68%"
        />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center">
        <Search className="w-10 h-10 text-stone-border-strong mb-4" />
        <h2 className="text-2xl font-medium text-ink tracking-[-0.02em] mb-2">Product not found</h2>
        <p className="text-sm text-ink-secondary max-w-md mb-6 leading-relaxed">
          This item may have been removed or is no longer listed in the catalog.
        </p>
        <Link
          to="/"
          className="h-10 px-5 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-sm font-medium transition-colors inline-flex items-center gap-2"
        >
          <ChevronLeft className="w-4 h-4" /> Back to catalog
        </Link>
      </div>
    );
  }

  const displayPrice = Number(product.cash_discount_price || product.price || 0);
  const regularPrice = Number(product.regular_price || displayPrice);
  const emiPrice = Math.ceil(displayPrice / 12);
  const discountPercent = regularPrice > displayPrice ? Math.round(((regularPrice - displayPrice) / regularPrice) * 100) : 0;

  const allImages = [product.image_display_url || product.image_url, ...(product.image_gallery || [])]
    .map(img => resolveMediaUrl(img))
    .filter((img): img is string => Boolean(img));
  const keyFeatures = Array.isArray(product.key_features) ? product.key_features : [];
  const specifications = Array.isArray(product.specifications) ? product.specifications : [];
  const reviews = Array.isArray(product.reviews) ? product.reviews : [];

  const avgRating =
    reviews.length > 0
      ? (reviews.reduce((acc: number, r: Review) => acc + Number(r.rating || 5), 0) / reviews.length).toFixed(1)
      : null;

  const ratingBreakdown = [5, 4, 3, 2, 1].map(star => {
    const count = reviews.filter((r: Review) => Number(r.rating) === star).length;
    const pct = reviews.length > 0 ? Math.round((count / reviews.length) * 100) : 0;
    return { s: star, p: pct };
  });

  const stockDotClass = product.stock === 0 ? 'bg-negative' : product.stock <= 5 ? 'bg-warning' : 'bg-positive';

  const detailTabItems: SwipeTabItem[] = [
    ...(specifications.length > 0
      ? [
          {
            id: 'specs',
            title: 'Specifications',
            icon: Cpu,
            content: (
              <div className="divide-y divide-stone-border">
                {specifications.map((group: SpecGroup, idx: number) => (
                  <div key={idx} className="first:pt-0 py-2 last:pb-0">
                    <button
                      type="button"
                      onClick={() => setExpandedSpec(expandedSpec === idx ? null : idx)}
                      className="w-full px-3 py-2.5 rounded-lg flex justify-between items-center transition-colors bg-stone-ground/60 hover:bg-stone-ground text-left"
                    >
                      <span className="font-medium text-ink text-sm">{group.groupName || group.group}</span>
                      <ChevronDown className={`w-4 h-4 text-ink-muted transition-transform ${expandedSpec === idx ? 'rotate-180' : ''}`} />
                    </button>
                    {expandedSpec === idx && (
                      <div className="px-3 pt-2 pb-1 divide-y divide-stone-border">
                        {(group.features || group.attributes)?.map((f: SpecAttribute, fIdx: number) => (
                          <div key={fIdx} className="py-2 flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-8 text-sm">
                            <span className="font-medium text-ink-secondary sm:w-1/3">{f.key || f.name}</span>
                            <span className="text-ink sm:w-2/3 leading-relaxed whitespace-pre-line">{f.value}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ),
          },
        ]
      : []),
    ...(product.description
      ? [
          {
            id: 'overview',
            title: 'Overview',
            icon: FileText,
            content: (
              <div className="text-sm text-ink-secondary leading-relaxed max-w-[72ch] whitespace-pre-line">
                {formatProductDescription(product.description)}
              </div>
            ),
          },
        ]
      : []),
    {
      id: 'reviews',
      title: `Reviews (${reviews.length})`,
      icon: MessageSquare,
      content: (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-5">
            <div className="flex items-center gap-3">
              {avgRating ? (
                <div className="inline-flex items-center gap-1.5 bg-primary text-primary-foreground px-3 py-1 rounded-[6px]">
                  <Star className="w-3.5 h-3.5 fill-current" />
                  <span className="font-mono tabular-nums font-medium text-xs">{avgRating}</span>
                </div>
              ) : null}
              <span className="text-xs text-ink-secondary">
                {reviews.length === 0 ? 'No verified reviews yet' : `Based on ${reviews.length} ${reviews.length === 1 ? 'review' : 'reviews'}`}
              </span>
            </div>

            <div className="space-y-2">
              {ratingBreakdown.map(bar => (
                <div key={bar.s} className="flex items-center gap-3 text-xs text-ink-secondary">
                  <span className="w-11 font-mono tabular-nums">{bar.s} star</span>
                  <div className="flex-1 h-1.5 rounded-[3px] bg-stone-raised overflow-hidden">
                    <div className="h-full bg-primary rounded-[3px]" style={{ width: `${bar.p}%` }} />
                  </div>
                  <span className="w-9 text-right font-mono tabular-nums text-ink-muted">{bar.p}%</span>
                </div>
              ))}
            </div>

            <div className="bg-stone-ground p-4 rounded-[12px] border border-stone-border space-y-3">
              <h3 className="font-medium text-ink text-sm">Review this product</h3>
              <p className="text-xs text-ink-secondary">Share hands-on notes on build quality, battery, or performance.</p>
              <button
                type="button"
                onClick={() => setShowReviewForm(!showReviewForm)}
                className="w-full h-9 bg-surface hover:bg-stone-raised border border-stone-border text-ink rounded-[8px] text-xs font-medium transition-colors"
              >
                {showReviewForm ? 'Cancel' : 'Write a review'}
              </button>

              {showReviewForm && (
                <form onSubmit={handleReviewSubmit} className="pt-3 border-t border-stone-border space-y-3">
                  <input
                    type="text"
                    required
                    value={reviewerName}
                    onChange={e => setReviewerName(e.target.value)}
                    placeholder="Your name"
                    className="w-full bg-surface border border-stone-border px-3 py-2 rounded-[8px] text-base sm:text-xs text-ink focus:border-cobalt outline-none transition-colors"
                  />
                  <select
                    value={newRating}
                    onChange={e => setNewRating(Number(e.target.value))}
                    className="w-full bg-surface border border-stone-border px-3 py-2 rounded-[8px] text-base sm:text-xs font-medium text-ink focus:border-cobalt outline-none transition-colors"
                  >
                    <option value={5}>5 — Excellent</option>
                    <option value={4}>4 — Good</option>
                    <option value={3}>3 — Average</option>
                    <option value={2}>2 — Poor</option>
                    <option value={1}>1 — Very poor</option>
                  </select>
                  <textarea
                    rows={3}
                    required
                    value={newComment}
                    onChange={e => setNewComment(e.target.value)}
                    placeholder="Write your feedback"
                    className="w-full bg-surface border border-stone-border px-3 py-2 rounded-[8px] text-base sm:text-xs text-ink focus:border-cobalt outline-none resize-none transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={submittingReview}
                    className="w-full h-9 bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-medium rounded-[8px] transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" /> {submittingReview ? 'Submitting...' : 'Submit review'}
                  </button>
                </form>
              )}
            </div>
          </div>

          <div className="lg:col-span-8">
            <h3 className="font-medium text-ink text-base mb-4">Buyer feedback</h3>
            {reviews.length === 0 ? (
              <div className="bg-stone-ground rounded-[12px] p-10 text-center border border-stone-border">
                <Star className="w-7 h-7 text-stone-border-strong mx-auto mb-2" />
                <p className="text-ink-secondary text-sm">No store reviews yet. Click AI review brief above to check Reddit/Quora web consensus, or write the first review.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {reviews.map((rev: Review, idx: number) => (
                  <div key={idx} className="bg-stone-ground border border-stone-border p-5 rounded-[12px]">
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-[6px] bg-surface flex items-center justify-center text-ink-muted border border-stone-border">
                          <UserIcon className="w-4 h-4" />
                        </div>
                        <div>
                          <span className="text-sm font-medium text-ink block">{rev.user_name}</span>
                          <span className="text-xs text-positive inline-flex items-center gap-1">
                            <CheckCircle className="w-3 h-3" /> Verified buyer
                          </span>
                        </div>
                      </div>
                      <div className="inline-flex items-center gap-1 bg-surface border border-stone-border px-2 py-0.5 rounded-[6px]">
                        <Star className="w-3 h-3 fill-ink text-ink" />
                        <span className="text-xs font-mono tabular-nums font-medium text-ink">{rev.rating}</span>
                      </div>
                    </div>
                    <p className="text-ink-secondary text-sm leading-relaxed">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ),
    },
  ];

  const activeDetailTabId = detailTabItems.some(t => t.id === detailTab)
    ? detailTab
    : (detailTabItems[0]?.id ?? 'reviews');

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 font-sans w-full animate-hw-enter">
      <ScrollIndex scroller="window" offset={120} selector="h2">
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="text-xs text-ink-muted mb-6 flex flex-wrap items-center gap-1.5">
          <Link to="/" className="hover:text-ink transition-colors">Store</Link>
          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          <Link to={`/?category=${product.category_slug || product.category}`} className="hover:text-ink transition-colors">
            {product.category_name || 'Catalog'}
          </Link>
          {product.brand && (
            <>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              <Link to={`/?search=${encodeURIComponent(product.brand)}`} className="text-ink font-medium hover:text-cobalt transition-colors">
                {product.brand}
              </Link>
            </>
          )}
        </nav>

        {/* Main 3-Column Product Architecture */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 mb-14 w-full items-start">
          {/* Gallery */}
          <div className="lg:col-span-5 flex flex-col-reverse md:flex-row gap-3 lg:sticky lg:top-28">
            {allImages.length > 1 && (
              <div className="flex md:flex-col gap-2 overflow-x-auto md:w-18 shrink-0 pb-1 md:pb-0">
                {allImages.map((img, idx) => (
                  <button
                    type="button"
                    key={idx}
                    onMouseEnter={() => setSelectedImage(img)}
                    onClick={() => setSelectedImage(img)}
                    className={`w-16 h-16 border rounded-[8px] p-1.5 shrink-0 overflow-hidden bg-white transition-colors ${
                      selectedImage === img ? 'border-primary ring-1 ring-primary' : 'border-stone-border hover:border-stone-border-strong'
                    }`}
                  >
                    <img src={img} alt={`${product.name} view ${idx + 1}`} className="w-full h-full object-contain" />
                  </button>
                ))}
              </div>
            )}

            <div className="w-full bg-white flex items-center justify-center relative overflow-hidden rounded-[12px] border border-stone-border aspect-square md:aspect-[4/4.3]">
              {selectedImage ? (
                <img
                  src={selectedImage}
                  alt={product.name}
                  onMouseMove={handleMouseMove}
                  onMouseLeave={() => setZoomStyle({ transformOrigin: 'center center', transform: 'scale(1)' })}
                  className="w-full h-full object-contain p-8 transition-transform duration-100 ease-out cursor-crosshair"
                  style={zoomStyle}
                />
              ) : (
                <div className="text-ink-muted text-sm">No image available</div>
              )}
            </div>
          </div>

          {/* Product Info */}
          <div className="lg:col-span-4 flex flex-col">
            <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-ink-muted mb-2">
              <span>{product.product_code || `SKU-${product.id}`}</span>
              <span>·</span>
              <span>{product.brand || product.category_name}</span>
            </div>

            <h1 className="text-2xl sm:text-[28px] font-medium leading-tight mb-4 text-ink tracking-[-0.02em]">
              {product.name}
            </h1>

            <div className="flex flex-wrap items-center gap-3 mb-6 pb-5 border-b border-stone-border">
              {avgRating ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-surface rounded-[6px] border border-stone-border">
                  <Star className="w-3.5 h-3.5 fill-ink text-ink" />
                  <span className="text-xs font-mono tabular-nums font-medium text-ink">{avgRating}</span>
                </div>
              ) : null}
              <span className="text-xs text-ink-secondary">
                {reviews.length === 0 ? 'No store reviews yet' : `${reviews.length} buyer ${reviews.length === 1 ? 'review' : 'reviews'}`}
              </span>
              <button
                type="button"
                onClick={handleRunAiAnalysis}
                disabled={analyzingAi}
                className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-cobalt-tint border border-cobalt/20 hover:border-cobalt text-cobalt text-xs font-medium transition-colors disabled:opacity-60"
              >
                <Bot className="w-3.5 h-3.5" />
                {analyzingAi ? 'Analyzing...' : 'AI review brief'}
              </button>
            </div>

            {(analyzingAi || aiAnalysis) && (
              <div className="mb-6 p-4 bg-surface border border-stone-border rounded-[12px]">
                <AIReasoning
                  streaming={analyzingAi}
                  steps={buildAiReasoningSteps(
                    'review',
                    product.name,
                    product.name,
                    aiAnalysis?.sources,
                  )}
                  answer={
                    aiAnalysis ? (
                      <div className="space-y-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-medium text-cobalt inline-flex items-center gap-1.5">
                            {aiAnalysis.source === 'web_community' || aiAnalysis.source === 'ai_overview' ? (
                              <Globe className="w-3.5 h-3.5" />
                            ) : (
                              <Bot className="w-3.5 h-3.5" />
                            )}
                            {aiAnalysis.source === 'web_community'
                              ? `Web community consensus · ${aiAnalysis.sentiment_label || 'Web consensus'}`
                              : aiAnalysis.source === 'ai_overview'
                                ? 'AI general overview'
                                : `Sentiment: ${aiAnalysis.sentiment_label || 'Unrated'}`}
                          </span>
                          {aiAnalysis.sentiment_score != null && (
                            <span className="font-mono tabular-nums font-medium text-ink bg-stone-ground px-2 py-0.5 rounded-[6px] border border-stone-border">
                              {aiAnalysis.sentiment_score}/100
                            </span>
                          )}
                        </div>
                        <p className="text-ink-secondary leading-relaxed">{aiAnalysis.summary}</p>
                        {Array.isArray(aiAnalysis.key_strengths) && aiAnalysis.key_strengths.length > 0 && (
                          <ul className="space-y-1 text-positive">
                            {aiAnalysis.key_strengths.map((s, idx) => (
                              <li key={idx}>+ {s}</li>
                            ))}
                          </ul>
                        )}
                        {Array.isArray(aiAnalysis.areas_for_improvement) && aiAnalysis.areas_for_improvement.length > 0 && (
                          <ul className="space-y-1 text-warning">
                            {aiAnalysis.areas_for_improvement.map((a, idx) => (
                              <li key={idx}>- {a}</li>
                            ))}
                          </ul>
                        )}
                        {Array.isArray(aiAnalysis.sources) && aiAnalysis.sources.filter(s => isSafeLinkUrl(s.url)).length > 0 && (
                          <div className="pt-2 border-t border-stone-border/70 flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-ink-muted mr-0.5">Sources:</span>
                            {aiAnalysis.sources
                              .filter(s => isSafeLinkUrl(s.url))
                              .slice(0, 4)
                              .map((src) => (
                                <a
                                  key={src.url}
                                  href={src.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-ground border border-stone-border text-[11px] text-cobalt hover:border-cobalt transition-colors max-w-full"
                                >
                                  <span className="truncate max-w-[180px]">{src.title}</span>
                                  <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                </a>
                              ))}
                          </div>
                        )}
                        {(!Array.isArray(aiAnalysis.sources) || aiAnalysis.sources.filter(s => isSafeLinkUrl(s.url)).length === 0) &&
                          Array.isArray(aiAnalysis.search_links) &&
                          aiAnalysis.search_links.filter(s => isSafeLinkUrl(s.url)).length > 0 && (
                            <div className="pt-2 border-t border-stone-border/70 flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] text-ink-muted mr-0.5">Explore discussions:</span>
                              {aiAnalysis.search_links
                                .filter(s => isSafeLinkUrl(s.url))
                                .map((src) => (
                                  <a
                                    key={src.url}
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-ground border border-stone-border text-[11px] text-cobalt hover:border-cobalt transition-colors"
                                  >
                                    <span>{src.title}</span>
                                    <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                                  </a>
                                ))}
                            </div>
                          )}
                      </div>
                    ) : undefined
                  }
                />
              </div>
            )}

            {product.variants && Array.isArray(product.variants) && product.variants.map((v, idx) => (
              <div key={idx} className="mb-5 w-full">
                <div className="text-xs font-medium text-ink-secondary mb-2">
                  {v.name}: <span className="text-ink ml-1">{selectedVariants[v.name]}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {v.options.map((opt: string, i: number) => (
                    <button
                      type="button"
                      key={i}
                      onClick={() => setSelectedVariants({ ...selectedVariants, [v.name]: opt })}
                      className={`px-3.5 py-2 rounded-[8px] text-xs font-medium transition-colors border ${
                        selectedVariants[v.name] === opt
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-stone-border bg-surface text-ink-secondary hover:border-stone-border-strong hover:text-ink'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ))}

            <h2 className="font-medium text-ink mb-3 text-sm">Key highlights</h2>
            <ul className="space-y-2 text-sm text-ink-secondary mb-5">
              {keyFeatures.length > 0 ? (
                keyFeatures.map((feat, idx) => (
                  <li key={idx} className="flex gap-2.5 leading-relaxed">
                    <span className="w-1.5 h-1.5 rounded-full bg-stone-border-strong mt-2 shrink-0" />
                    <span>{typeof feat === 'string' ? feat : JSON.stringify(feat)}</span>
                  </li>
                ))
              ) : (
                <li className="text-ink-muted">Standard manufacturer specifications apply.</li>
              )}
            </ul>

            {specifications.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setDetailTab('specs');
                  document.getElementById('details-section')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="text-cobalt hover:text-cobalt-hover font-medium text-xs inline-flex items-center gap-1 w-max transition-colors"
              >
                <ChevronDown className="w-4 h-4 shrink-0" /> Jump to full specifications
              </button>
            )}
          </div>

          {/* Sticky Buy Box */}
          <div className="lg:col-span-3">
            <div className="border border-stone-border rounded-[12px] bg-surface overflow-hidden lg:sticky lg:top-28">
              {/* Signature 1px hardware datum strip */}
              <div className="px-5 py-2.5 bg-stone-ground border-b border-stone-border flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="inline-flex items-center gap-1.5 text-ink">
                  <span className={`w-1.5 h-1.5 rounded-full ${stockDotClass}`} />
                  {product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}
                </span>
                {discountPercent > 0 && (
                  <span className="text-positive font-medium">-{discountPercent}%</span>
                )}
              </div>

              <div className="p-5">
                <div className="mb-5">
                  <div className="text-[28px] font-mono tabular-nums font-semibold text-ink tracking-[-0.02em] leading-none">
                    ৳{paymentMethod === 'emi' ? `${emiPrice.toLocaleString()}/mo` : displayPrice.toLocaleString()}
                  </div>
                  {discountPercent > 0 && (
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-xs font-mono tabular-nums text-ink-muted line-through">
                        ৳{regularPrice.toLocaleString()}
                      </span>
                      <span className="text-xs font-mono tabular-nums font-medium text-positive">Save ৳{(regularPrice - displayPrice).toLocaleString()}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-2 mb-5">
                  <label className={`flex items-start gap-3 p-3 border rounded-[8px] cursor-pointer transition-colors ${paymentMethod === 'cash' ? 'bg-cobalt-tint border-cobalt' : 'border-stone-border hover:border-stone-border-strong'}`}>
                    <input type="radio" name="payment" value="cash" className="mt-0.5 accent-cobalt" checked={paymentMethod === 'cash'} onChange={() => setPaymentMethod('cash')} />
                    <div>
                      <div className="font-medium text-xs text-ink">Cash discount price</div>
                      <div className="text-ink-muted text-[11px] mt-0.5">Card, bKash, Nagad, or COD</div>
                    </div>
                  </label>

                  <label className={`flex items-start gap-3 p-3 border rounded-[8px] cursor-pointer transition-colors ${paymentMethod === 'emi' ? 'bg-cobalt-tint border-cobalt' : 'border-stone-border hover:border-stone-border-strong'}`}>
                    <input type="radio" name="payment" value="emi" className="mt-0.5 accent-cobalt" checked={paymentMethod === 'emi'} onChange={() => setPaymentMethod('emi')} />
                    <div>
                      <div className="font-medium text-xs text-ink">12-month 0% EMI</div>
                      <div className="text-cobalt font-mono tabular-nums text-[11px] mt-0.5">৳{emiPrice.toLocaleString()} / month</div>
                    </div>
                  </label>
                </div>

                <div className="space-y-2 mb-5 text-xs text-ink-secondary bg-stone-ground p-3 rounded-[8px] border border-stone-border">
                  <div className="flex gap-2 items-center">
                    <Truck className="w-4 h-4 text-ink-muted shrink-0" />
                    <span>{displayPrice >= 5000 ? 'Eligible for free delivery' : 'Standard delivery: ৳120'}</span>
                  </div>
                  <div className="flex gap-2 items-center">
                    <ShieldCheck className="w-4 h-4 text-ink-muted shrink-0" />
                    <span>Official warranty & 7-day replacement</span>
                  </div>
                </div>

                {product.stock > 0 && (
                  <div className="space-y-3 border-b border-stone-border pb-4 mb-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-ink-secondary">Quantity</span>
                      <PopStepper
                        value={quantity}
                        min={1}
                        max={Math.min(10, product.stock)}
                        onChange={setQuantity}
                      />
                    </div>

                    <ParticleButton
                      fullWidth
                      variant="default"
                      size="lg"
                      onClick={() => {
                        addToCart(product, quantity, selectedVariants);
                      }}
                      successLabel="Added to bag"
                      className="w-full h-11 rounded-[8px]"
                    >
                      Add to shopping bag
                    </ParticleButton>

                    <button
                      type="button"
                      onClick={handleAddToBag}
                      className="w-full h-10 bg-stone-ground border border-stone-border hover:border-cobalt text-ink rounded-[8px] text-xs font-medium transition-colors"
                    >
                      Buy now & checkout
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => toggleWishlist(product)}
                    className={`flex items-center justify-center gap-1.5 text-xs font-medium h-9 rounded-[8px] border transition-colors ${
                      isSaved(product.id)
                        ? 'bg-cobalt-tint border-cobalt text-cobalt'
                        : 'bg-surface border-stone-border text-ink-secondary hover:border-stone-border-strong hover:text-ink'
                    }`}
                  >
                    <Bookmark className={`w-3.5 h-3.5 ${isSaved(product.id) ? 'fill-current' : ''}`} />
                    {isSaved(product.id) ? 'Saved' : 'Save'}
                  </button>
                  <button
                    type="button"
                    onClick={() => addToCompare(product)}
                    className="flex items-center justify-center gap-1.5 text-xs font-medium h-9 rounded-[8px] border border-stone-border bg-surface text-ink-secondary hover:border-cobalt hover:text-cobalt transition-colors"
                  >
                    <Scale className="w-3.5 h-3.5" /> Compare
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Frequently Bought Together */}
        {similarProducts.length > 0 && (
          <section className="mb-14 max-w-5xl">
            <h2 className="text-xl font-medium text-ink tracking-[-0.02em] mb-4">Pair with another item</h2>
            <div className="flex flex-col md:flex-row items-start md:items-center gap-5 bg-surface p-5 rounded-[12px] border border-stone-border">
              <div className="flex items-center gap-3 shrink-0">
                <div className="bg-white p-2.5 rounded-[8px] border border-stone-border">
                  <img src={selectedImage} alt={product.name} className="w-16 h-16 object-contain" />
                </div>
                <span className="text-lg text-ink-muted">+</span>
                <div className="bg-white p-2.5 rounded-[8px] border border-stone-border">
                  <img
                    src={resolveMediaUrl(similarProducts[0].image_display_url || similarProducts[0].image_url) || '/assets/auratech-logo-mark.png'}
                    alt={similarProducts[0].name}
                    className="w-16 h-16 object-contain"
                  />
                </div>
              </div>
              <div className="space-y-1 flex-1 min-w-0">
                <p className="text-sm font-medium text-ink line-clamp-2">
                  {product.name} + {similarProducts[0].name}
                </p>
                <div className="text-xs text-ink-secondary">
                  Combined total:{' '}
                  <span className="text-ink font-mono tabular-nums font-semibold text-base ml-1">
                    ৳{(displayPrice + Number(similarProducts[0].cash_discount_price || similarProducts[0].price || 0)).toLocaleString()}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleAddBundle}
                className="h-10 px-5 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-xs font-medium transition-colors w-full md:w-auto shrink-0"
              >
                Add both to bag
              </button>
            </div>
          </section>
        )}

        {/* Unified Specifications / Overview / Reviews SmoothTab */}
        <div id="details-section" className="scroll-mt-28" />
        <section className="mb-14 max-w-6xl space-y-4">
          <h2 className="text-xl font-medium tracking-[-0.02em] text-ink">Specifications, overview & reviews</h2>
          <SmoothTab
            items={detailTabItems}
            value={activeDetailTabId}
            onChange={setDetailTab}
            label="Product details"
          />
        </section>

        {/* Page Helpfulness Rating */}
        <section className="mb-10 max-w-5xl">
          <h2 className="text-xl font-medium tracking-[-0.02em] text-ink mb-4">Listing quality</h2>
          <HelpfulRating
            question="Were these hardware specs & reviews helpful?"
            lowReasons={['Specs incomplete', 'Missing benchmarks', 'Need more photos', 'Pricing unclear']}
            highReasons={['Clear specifications', 'Helpful AI brief', 'Transparent BDT pricing']}
            onSubmit={(payload) => {
              try {
                const key = 'auratech_listing_ratings';
                const prev = JSON.parse(localStorage.getItem(key) || '[]');
                const list = Array.isArray(prev) ? prev.slice(-19) : [];
                list.push({ productId: product.id, ...payload, submittedAt: new Date().toISOString() });
                localStorage.setItem(key, JSON.stringify(list));
              } catch {
                // Ignore storage quota errors
              }
            }}
          />
        </section>
      </ScrollIndex>
    </div>
  );
};
