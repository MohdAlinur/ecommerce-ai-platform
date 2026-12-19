import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ShieldCheck,
  RotateCcw,
  Truck,
  CreditCard,
  PackageSearch,
  CheckCircle2,
  AlertCircle,
  Phone,
  ArrowRight,
  Clock,
  Smartphone,
  Calculator,
} from 'lucide-react';
import { fetchCarePages, trackCareOrder, getApiErrorMessage } from '../api';
import type { CarePagesResponse, CareSlug, TrackedOrderResponse } from '../types';
import { RevealAndCopy } from '../components/reveal-copy';
import { FeedbackComponent } from '../components/feedback';

const CARE_TABS: { id: CareSlug; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'warranty', label: 'Official brand warranty', shortLabel: 'Warranty', icon: ShieldCheck },
  { id: 'replacement', label: '7-day defect replacement', shortLabel: '7-Day Return', icon: RotateCcw },
  { id: 'delivery', label: 'Delivery & shipping', shortLabel: 'Delivery', icon: Truck },
  { id: 'payments', label: 'Card, bKash, Nagad & COD', shortLabel: 'Payments', icon: CreditCard },
  { id: 'track', label: 'Order tracking', shortLabel: 'Track Order', icon: PackageSearch },
];

const VALID_SLUGS = new Set<CareSlug>(['warranty', 'replacement', 'delivery', 'payments', 'track']);

export const CarePage: React.FC = () => {
  const { slug } = useParams<{ slug?: string }>();
  const navigate = useNavigate();

  const activeSlug: CareSlug = slug && VALID_SLUGS.has(slug as CareSlug) ? (slug as CareSlug) : 'warranty';

  const [data, setData] = useState<CarePagesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [orderRef, setOrderRef] = useState('');
  const [contact, setContact] = useState('');
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [tracked, setTracked] = useState<TrackedOrderResponse | null>(null);

  const [estimateSubtotal, setEstimateSubtotal] = useState('4500');
  const [estimateCity, setEstimateCity] = useState('Dhaka');

  useEffect(() => {
    let cancelled = false;
    fetchCarePages()
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoadError('');
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(getApiErrorMessage(err, 'Could not load store policies right now.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleTabChange = (nextSlug: CareSlug) => {
    navigate(`/care/${nextSlug}`);
  };

  const handleTrackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTracked(null);
    if (!orderRef.trim()) {
      setTrackError('Enter your Order ID or Transaction Reference.');
      return;
    }
    setTrackingLoading(true);
    try {
      const res = await trackCareOrder({
        reference: orderRef.trim(),
        contact: contact.trim() || undefined,
      });
      setTracked(res);
    } catch (err: unknown) {
      setTrackError(getApiErrorMessage(err, 'No matching order found. Check your order reference and email or phone.'));
    } finally {
      setTrackingLoading(false);
    }
  };

  const shippingEstimate = useMemo(() => {
    const threshold = data?.shipping_rules.free_threshold ?? 5000;
    const fee = data?.shipping_rules.standard_fee ?? 120;
    const amount = Math.max(0, Number(estimateSubtotal) || 0);
    const qualifiesFree = amount >= threshold && amount > 0;
    const zone = data?.shipping_rules.zones.find((z) => z.city === estimateCity) || {
      city: estimateCity,
      eta: '2–3 business days',
      courier: 'Nationwide Courier',
    };
    return {
      fee: amount === 0 ? 0 : qualifiesFree ? 0 : fee,
      qualifiesFree,
      shortfall: Math.max(0, threshold - amount),
      zone,
      threshold,
    };
  }, [data, estimateSubtotal, estimateCity]);

  const currentPolicy = activeSlug !== 'track' ? data?.pages[activeSlug] : null;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-10 w-full space-y-6 sm:space-y-8 font-sans animate-hw-enter">
      <section className="bg-surface rounded-[16px] border border-stone-border p-5 sm:p-8 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-mono text-cobalt bg-cobalt-tint border border-cobalt/20 px-2.5 py-1 rounded-[6px]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Ordering & care center</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-medium text-ink tracking-[-0.025em]">
            {activeSlug === 'track' ? 'Track your order & care eligibility' : currentPolicy?.title || 'Ordering & care'}
          </h1>
          <p className="text-sm text-ink-secondary leading-relaxed">
            {activeSlug === 'track'
              ? 'Check live dispatch status, courier updates, 7-day replacement window, and brand warranty coverage.'
              : currentPolicy?.subtitle || 'Official warranty coverage, 7-day defect replacement, nationwide BDT shipping, and verified payment options.'}
          </p>
        </div>

        <div className="w-full lg:w-auto bg-stone-ground border border-stone-border rounded-[12px] p-4 flex items-center gap-3.5 shrink-0">
          <div className="w-10 h-10 rounded-[8px] bg-primary/10 text-cobalt flex items-center justify-center shrink-0">
            <Phone className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-ink-muted">
              Support desk · {data?.support_desk.hours || '10:00 AM – 8:00 PM'}
            </p>
            <p className="text-sm font-mono tabular-nums font-semibold text-ink mt-0.5">
              {data?.support_desk.hotline || '16793'} · {data?.support_desk.phone || '+880 1700-000000'}
            </p>
          </div>
        </div>
      </section>

      <nav aria-label="Ordering and care sections" className="w-full overflow-x-auto no-scrollbar pb-1">
        <div className="inline-flex sm:flex sm:flex-wrap items-center gap-2 min-w-max sm:min-w-0">
          {CARE_TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeSlug === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => handleTabChange(tab.id)}
                className={`min-h-11 px-3.5 sm:px-4 rounded-[10px] text-xs sm:text-sm font-medium border transition-colors inline-flex items-center gap-2 whitespace-nowrap ${
                  isActive
                    ? 'bg-primary border-primary text-primary-foreground'
                    : 'bg-surface border-stone-border text-ink-secondary hover:text-ink hover:border-stone-border-strong'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="sm:hidden">{tab.shortLabel}</span>
                <span className="hidden sm:inline">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {loading ? (
        <div className="bg-surface rounded-[12px] border border-stone-border p-12 flex flex-col items-center justify-center gap-3 text-ink-muted">
          <div className="w-6 h-6 border-2 border-stone-border border-t-cobalt rounded-full animate-spin" />
          <span className="text-xs font-medium">Loading store policies...</span>
        </div>
      ) : loadError ? (
        <div className="bg-negative-tint border border-negative/25 rounded-[12px] p-6 text-sm text-negative flex items-center gap-2.5">
          <AlertCircle className="w-5 h-5 shrink-0" />
          <span>{loadError}</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-6">
            {currentPolicy && (
              <>
                <section className="bg-surface rounded-[12px] border border-stone-border p-5 sm:p-7 space-y-5">
                  <div>
                    <h2 className="text-lg font-medium text-ink">Policy highlights</h2>
                    <p className="text-xs text-ink-muted mt-0.5">
                      Backed by live AuraTech Bangladesh catalog terms ({data?.store_metrics.active_products ?? 0} in-stock models across {data?.store_metrics.brands_count ?? 0} brands)
                    </p>
                  </div>

                  <ul className="space-y-3">
                    {currentPolicy.highlights.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-ink-secondary leading-relaxed">
                        <CheckCircle2 className="w-4 h-4 text-positive shrink-0 mt-0.5" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="bg-surface rounded-[12px] border border-stone-border p-5 sm:p-7 space-y-4">
                  <h2 className="text-lg font-medium text-ink">How it works</h2>
                  <ol className="space-y-3">
                    {currentPolicy.steps.map((step, idx) => (
                      <li key={idx} className="flex items-start gap-3 text-sm text-ink-secondary leading-relaxed">
                        <span className="w-6 h-6 rounded-[6px] bg-cobalt-tint text-cobalt font-mono text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </section>

                {activeSlug === 'delivery' && data?.shipping_rules && (
                  <section className="bg-surface rounded-[12px] border border-stone-border p-5 sm:p-7 space-y-5">
                    <div className="flex items-center gap-2">
                      <Calculator className="w-4 h-4 text-cobalt" />
                      <h2 className="text-lg font-medium text-ink">BDT shipping estimator</h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="care-subtotal" className="block text-xs font-medium text-ink-secondary mb-1.5">
                          Estimated order subtotal (৳)
                        </label>
                        <input
                          id="care-subtotal"
                          type="number"
                          min={0}
                          value={estimateSubtotal}
                          onChange={(e) => setEstimateSubtotal(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-[8px] border border-stone-border bg-stone-ground text-base sm:text-sm font-mono tabular-nums text-ink focus:outline-none focus:border-cobalt focus:bg-surface"
                        />
                      </div>
                      <div>
                        <label htmlFor="care-city" className="block text-xs font-medium text-ink-secondary mb-1.5">
                          Delivery destination
                        </label>
                        <select
                          id="care-city"
                          value={estimateCity}
                          onChange={(e) => setEstimateCity(e.target.value)}
                          className="w-full h-11 px-3.5 rounded-[8px] border border-stone-border bg-stone-ground text-base sm:text-sm text-ink focus:outline-none focus:border-cobalt focus:bg-surface"
                        >
                          {data.shipping_rules.zones.map((z) => (
                            <option key={z.city} value={z.city}>
                              {z.city} ({z.eta})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="bg-stone-ground border border-stone-border rounded-[10px] p-4 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                      <div>
                        <span className="text-ink-muted block">Delivery fee</span>
                        <span className="text-lg font-mono tabular-nums font-semibold text-ink mt-0.5 block">
                          {shippingEstimate.fee === 0 ? '৳0 (Free)' : `৳${shippingEstimate.fee}`}
                        </span>
                      </div>
                      <div>
                        <span className="text-ink-muted block">Estimated arrival</span>
                        <span className="text-sm font-medium text-ink mt-1 block">{shippingEstimate.zone.eta}</span>
                      </div>
                      <div>
                        <span className="text-ink-muted block">Courier partner</span>
                        <span className="text-sm font-medium text-ink mt-1 block">{shippingEstimate.zone.courier}</span>
                      </div>
                    </div>

                    {!shippingEstimate.qualifiesFree && shippingEstimate.shortfall > 0 && (
                      <p className="text-xs text-ink-secondary">
                        Add <span className="font-mono font-medium text-ink">৳{shippingEstimate.shortfall.toLocaleString()}</span> more to unlock free delivery (৳{shippingEstimate.threshold.toLocaleString()}+).
                      </p>
                    )}
                  </section>
                )}

                {activeSlug === 'payments' && data?.payment_methods && (
                  <section className="bg-surface rounded-[12px] border border-stone-border p-5 sm:p-7 space-y-4">
                    <h2 className="text-lg font-medium text-ink">Accepted checkout methods</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {data.payment_methods.map((pm) => (
                        <div key={pm.id} className="p-4 rounded-[10px] border border-stone-border bg-stone-ground space-y-1">
                          <div className="flex items-center gap-2 text-sm font-medium text-ink">
                            {pm.id === 'card' ? (
                              <CreditCard className="w-4 h-4 text-cobalt shrink-0" />
                            ) : pm.id === 'cod' ? (
                              <Truck className="w-4 h-4 text-cobalt shrink-0" />
                            ) : (
                              <Smartphone className="w-4 h-4 text-cobalt shrink-0" />
                            )}
                            <span>{pm.label}</span>
                          </div>
                          <p className="text-xs text-ink-secondary">{pm.detail}</p>
                        </div>
                      ))}
                    </div>

                    <div className="pt-2 flex flex-wrap items-center justify-between gap-2 bg-stone-ground border border-stone-border rounded-[10px] px-4 py-3">
                      <span className="text-xs text-ink-secondary">bKash / Nagad merchant number</span>
                      <RevealAndCopy cardNumber={data.support_desk.merchant_wallet} />
                    </div>
                  </section>
                )}

                {currentPolicy.exclusions.length > 0 && (
                  <section className="bg-surface rounded-[12px] border border-stone-border p-5 sm:p-6 space-y-3">
                    <h2 className="text-sm font-medium text-ink">Important notes & exclusions</h2>
                    <ul className="space-y-2 text-xs text-ink-secondary leading-relaxed">
                      {currentPolicy.exclusions.map((ex, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <AlertCircle className="w-3.5 h-3.5 text-warning shrink-0 mt-0.5" />
                          <span>{ex}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}

            {activeSlug === 'track' && (
              <section className="bg-surface rounded-[12px] border border-stone-border p-5 sm:p-7 space-y-4">
                <h2 className="text-lg font-medium text-ink">Live status & care verification</h2>
                <p className="text-sm text-ink-secondary leading-relaxed">
                  Use the Order Tracker panel on this page with your Order ID (or bKash/Nagad TrxID) and the email or phone number used at checkout. Signed-in customers automatically see full unmasked tracking numbers and can also inspect thermal receipts inside{' '}
                  <Link to="/dashboard" className="text-cobalt font-medium hover:underline">
                    Account & orders
                  </Link>
                  .
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                  <div className="p-3.5 rounded-[10px] bg-stone-ground border border-stone-border">
                    <Clock className="w-4 h-4 text-cobalt mb-1.5" />
                    <div className="text-xs font-medium text-ink">Instant verification</div>
                    <p className="text-[11px] text-ink-muted mt-0.5">Live status straight from AuraTech orders</p>
                  </div>
                  <div className="p-3.5 rounded-[10px] bg-stone-ground border border-stone-border">
                    <RotateCcw className="w-4 h-4 text-cobalt mb-1.5" />
                    <div className="text-xs font-medium text-ink">7-day check</div>
                    <p className="text-[11px] text-ink-muted mt-0.5">Automatic replacement window check</p>
                  </div>
                  <div className="p-3.5 rounded-[10px] bg-stone-ground border border-stone-border">
                    <ShieldCheck className="w-4 h-4 text-cobalt mb-1.5" />
                    <div className="text-xs font-medium text-ink">Privacy protected</div>
                    <p className="text-[11px] text-ink-muted mt-0.5">Masked tracking for guest lookups</p>
                  </div>
                </div>
              </section>
            )}
          </div>

          <aside className="lg:col-span-5 space-y-5">
            <section className="bg-surface rounded-[12px] border border-stone-border p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2.5 border-b border-stone-border pb-3.5">
                <PackageSearch className="w-5 h-5 text-cobalt shrink-0" />
                <div>
                  <h2 className="text-base font-medium text-ink">Order tracker & eligibility check</h2>
                  <p className="text-xs text-ink-muted">Verify dispatch, 7-day replacement, and warranty status</p>
                </div>
              </div>

              <form onSubmit={handleTrackSubmit} className="space-y-3.5">
                <div>
                  <label htmlFor="care-order-ref" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Order ID or Transaction Reference
                  </label>
                  <input
                    id="care-order-ref"
                    type="text"
                    required
                    value={orderRef}
                    onChange={(e) => setOrderRef(e.target.value)}
                    placeholder="e.g. 1042 or TXN-BKASH-..."
                    className="w-full h-11 px-3.5 rounded-[8px] border border-stone-border bg-stone-ground text-base sm:text-sm font-mono text-ink placeholder:font-sans placeholder:text-ink-muted focus:outline-none focus:border-cobalt focus:bg-surface"
                  />
                </div>

                <div>
                  <label htmlFor="care-order-contact" className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Checkout email or phone (required for guests)
                  </label>
                  <input
                    id="care-order-contact"
                    type="text"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="name@example.com or 017XXXXXXXX"
                    className="w-full h-11 px-3.5 rounded-[8px] border border-stone-border bg-stone-ground text-base sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-cobalt focus:bg-surface"
                  />
                </div>

                <button
                  type="submit"
                  disabled={trackingLoading}
                  className="w-full h-11 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-sm font-medium transition-colors disabled:opacity-60 inline-flex items-center justify-center gap-2"
                >
                  {trackingLoading ? 'Checking order...' : 'Check status & eligibility'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              {trackError && (
                <div role="alert" className="p-3 rounded-[8px] bg-negative-tint border border-negative/25 text-xs text-negative flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{trackError}</span>
                </div>
              )}

              {tracked && (
                <div className="space-y-3.5 pt-3 border-t border-stone-border">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-mono font-semibold text-sm text-ink">Order #{tracked.order_id}</span>
                    <span
                      className={`px-2.5 py-1 rounded-[6px] text-xs font-medium border ${
                        tracked.status === 'DELIVERED' || tracked.status === 'COMPLETED'
                          ? 'bg-positive-tint text-positive border-positive/25'
                          : tracked.status === 'CANCELLED' || tracked.status === 'REFUNDED'
                            ? 'bg-negative-tint text-negative border-negative/25'
                            : 'bg-cobalt-tint text-cobalt border-cobalt/25'
                      }`}
                    >
                      {tracked.status}
                    </span>
                  </div>

                  <div className="bg-stone-ground rounded-[8px] border border-stone-border p-3.5 space-y-2 text-xs">
                    <div className="flex justify-between gap-3">
                      <span className="text-ink-muted">Payment</span>
                      <span className="font-medium text-ink">
                        {tracked.payment_status} · {tracked.payment_method.toUpperCase()}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-ink-muted">Items / Total</span>
                      <span className="font-mono tabular-nums font-medium text-ink">
                        {tracked.items_count} item(s) · ৳{tracked.total_amount.toLocaleString()}
                      </span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span className="text-ink-muted">Destination</span>
                      <span className="font-medium text-ink">{tracked.city}</span>
                    </div>
                    {tracked.tracking_number && (
                      <div className="pt-2 border-t border-stone-border flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-ink-muted">
                          {tracked.courier_name || 'Courier'} {tracked.tracking_masked ? '(masked)' : ''}
                        </span>
                        {tracked.tracking_masked ? (
                          <span className="font-mono text-ink bg-surface border border-stone-border px-2.5 py-1 rounded-[6px]">
                            {tracked.tracking_number}
                          </span>
                        ) : (
                          <RevealAndCopy cardNumber={tracked.tracking_number} />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 text-xs">
                    <div
                      className={`p-3 rounded-[8px] border ${
                        tracked.eligibility.replacement_7day.eligible
                          ? 'bg-positive-tint border-positive/25 text-positive'
                          : 'bg-stone-ground border-stone-border text-ink-secondary'
                      }`}
                    >
                      <div className="font-medium">7-day defect replacement</div>
                      <p className="mt-0.5 leading-relaxed">{tracked.eligibility.replacement_7day.reason}</p>
                    </div>
                    <div
                      className={`p-3 rounded-[8px] border ${
                        tracked.eligibility.official_warranty.covered
                          ? 'bg-cobalt-tint border-cobalt/25 text-cobalt'
                          : 'bg-stone-ground border-stone-border text-ink-secondary'
                      }`}
                    >
                      <div className="font-medium">
                        Official brand warranty · {tracked.eligibility.official_warranty.status_label}
                      </div>
                      <p className="mt-0.5 leading-relaxed text-ink-secondary">
                        {tracked.eligibility.official_warranty.note}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </section>

            <section className="bg-surface rounded-[12px] border border-stone-border p-5 space-y-3">
              <h3 className="text-sm font-medium text-ink">Was this policy guide clear?</h3>
              <FeedbackComponent title="Ordering & care help" storageKey="auratech_care_feedback" />
            </section>
          </aside>
        </div>
      )}
    </div>
  );
};

export default CarePage;
