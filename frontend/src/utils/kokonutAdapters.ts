import type { AIReviewSource, OrderData } from '../types.ts';
import { isSafeLinkUrl } from './safeFormat.ts';

export interface ReceiptAdapterOutput {
  merchant: string;
  order: string;
  date: string;
  currency: string;
  tax: number;
  shippingFee: number;
  discountAmount: number;
  totalAmount: number;
  items: { name: string; quantity: number; price: number }[];
}

export interface MetricAdapterPoint {
  date: string;
  parts: number[];
}

export interface TransactionAdapterItem {
  id: string;
  name: string;
  category: string;
  amount: string;
  date: string;
  time: string;
  transactionId: string;
  paymentMethod: string;
  cardNumber: string;
  cardType: string;
  methodKey: OrderData['payment_method'];
}

export interface ReasoningAdapterStep {
  id: string;
  kind: 'thought' | 'search' | 'read';
  text: string;
  sources?: { url: string; title?: string }[];
}

function toSafeNumber(val: string | number | undefined | null): number {
  const num = Number(val ?? 0);
  return Number.isFinite(num) ? num : 0;
}

export function orderToReceiptProps(order: OrderData): ReceiptAdapterOutput {
  const items = (order.items || []).map((item) => ({
    name: item.product_name || 'Hardware Item',
    quantity: Math.max(1, Number(item.quantity) || 1),
    price: toSafeNumber(item.price),
  }));

  const shippingFee = toSafeNumber(order.shipping_fee);
  const discountAmount = toSafeNumber(order.discount_amount);
  const totalAmount = toSafeNumber(order.total_amount);

  const dt = new Date(order.created_at);
  const dateLabel = Number.isNaN(dt.getTime())
    ? order.created_at
    : dt.toLocaleDateString('en-US', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

  return {
    merchant: 'AuraTech Bangladesh',
    order: `#${order.id}`,
    date: dateLabel,
    currency: '৳',
    tax: 0,
    shippingFee,
    discountAmount,
    totalAmount,
    items,
  };
}

export function salesTrendToMetricData(
  salesTrend: { date: string; revenue: number; orders?: number }[],
  referenceDate: Date = new Date(),
  minDays: number = 14,
): MetricAdapterPoint[] {
  const count = Math.max(minDays, salesTrend.length);
  const paddedRevenues = new Array<number>(count).fill(0);
  const offset = count - salesTrend.length;
  for (let i = 0; i < salesTrend.length; i++) {
    paddedRevenues[offset + i] = Math.max(0, toSafeNumber(salesTrend[i]?.revenue));
  }

  const endMs = Date.UTC(
    referenceDate.getUTCFullYear(),
    referenceDate.getUTCMonth(),
    referenceDate.getUTCDate(),
  );
  const dayMs = 86_400_000;

  return paddedRevenues.map((rev, idx) => {
    const d = new Date(endMs - (count - 1 - idx) * dayMs);
    return {
      date: d.toISOString().slice(0, 10),
      parts: [Math.round(rev)],
    };
  });
}

const PAYMENT_LABELS: Record<OrderData['payment_method'], string> = {
  cod: 'Cash on Delivery',
  bkash: 'bKash Transfer',
  nagad: 'Nagad Transfer',
  card: 'Card Reference',
};

export function ordersToTransactionItems(orders: OrderData[]): TransactionAdapterItem[] {
  return orders.map((order) => {
    const dt = new Date(order.created_at);
    const validDate = !Number.isNaN(dt.getTime());
    const date = validDate
      ? dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : '';
    const time = validDate
      ? dt.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })
      : '';

    const total = Math.round(toSafeNumber(order.total_amount));
    const itemCount = order.items?.length ?? 0;

    return {
      id: String(order.id),
      name: order.customer_name || `Order #${order.id}`,
      category: `${order.status} · ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`,
      amount: `৳${total.toLocaleString('en-US')}`,
      date,
      time,
      transactionId: order.transaction_id || `ORD-${order.id}`,
      paymentMethod: PAYMENT_LABELS[order.payment_method] || order.payment_method.toUpperCase(),
      cardNumber: order.payment_method === 'card' && order.card_last4 ? order.card_last4 : '',
      cardType:
        order.payment_method === 'card'
          ? order.card_brand || 'Card'
          : order.bkash_trx_id || order.payment_status,
      methodKey: order.payment_method,
    };
  });
}

export function paginateItems<T>(
  items: readonly T[],
  page: number,
  pageSize: number,
): { items: T[]; currentPage: number; totalPages: number } {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const currentPage = Math.min(Math.max(1, Math.floor(page)), totalPages);
  const start = (currentPage - 1) * safeSize;
  return {
    items: items.slice(start, start + safeSize),
    currentPage,
    totalPages,
  };
}

export function getPaginationWindow(
  currentPage: number,
  totalPages: number,
): (number | 'ellipsis')[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const left = Math.max(2, currentPage - 1);
  const right = Math.min(totalPages - 1, currentPage + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p++) {
    pages.push(p);
  }
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export function maskRevealTokens(raw: string): {
  tokens: string[];
  hiddenIndexes: number[];
  separator: string;
} {
  const cleaned = (raw || '').trim();
  if (!cleaned) {
    return { tokens: ['----'], hiddenIndexes: [], separator: ' ' };
  }
  if (cleaned.includes(' ')) {
    const tokens = cleaned.split(/\s+/).filter(Boolean);
    const hidden =
      tokens.length >= 3
        ? tokens.slice(1, -1).map((_, idx) => idx + 1)
        : tokens.length === 2
          ? [0]
          : [];
    return { tokens, hiddenIndexes: hidden, separator: ' ' };
  }
  if (cleaned.includes('-')) {
    const tokens = cleaned.split('-').filter(Boolean);
    const hidden =
      tokens.length >= 3
        ? tokens.slice(1, -1).map((_, idx) => idx + 1)
        : tokens.length === 2
          ? [0]
          : [];
    return { tokens, hiddenIndexes: hidden, separator: '-' };
  }
  const chunkSize = Math.max(4, Math.ceil(cleaned.length / 3));
  const tokens: string[] = [];
  for (let i = 0; i < cleaned.length; i += chunkSize) {
    tokens.push(cleaned.slice(i, i + chunkSize));
  }
  const hidden =
    tokens.length >= 3
      ? [1]
      : tokens.length === 2
        ? [0]
        : [];
  return { tokens, hiddenIndexes: hidden, separator: ' ' };
}

export function buildAiReasoningSteps(
  mode: 'chat' | 'compare' | 'review',
  query: string,
  activeProductName?: string,
  rawSources?: AIReviewSource[],
): ReasoningAdapterStep[] {
  const safeSources = (rawSources || []).filter(
    (src) => typeof src?.url === 'string' && /^https?:\/\//i.test(src.url) && isSafeLinkUrl(src.url),
  );

  if (mode === 'review') {
    const subject = activeProductName || query || 'this product';
    const steps: ReasoningAdapterStep[] = [
      {
        id: 'rev-store',
        kind: 'read',
        text: `Checking AuraTech verified store reviews for ${subject}`,
      },
      {
        id: 'rev-web',
        kind: 'search',
        text: `Checking Reddit, Quora & hardware reviews for ${subject}`,
        sources: safeSources.length > 0 ? safeSources : undefined,
      },
      {
        id: 'rev-synth',
        kind: 'thought',
        text: `Synthesizing key strengths, trade-offs, and community sentiment for ${subject}.`,
      },
    ];
    return steps;
  }

  if (mode === 'compare') {
    return [
      {
        id: 'cmp-specs',
        kind: 'read',
        text: 'Loading structured specifications, BDT pricing, and live stock counts',
      },
      {
        id: 'cmp-verdict',
        kind: 'thought',
        text: 'Comparing display, chipset, battery, and value-per-taka across selected models.',
      },
    ];
  }

  const trimmed = (query || '').trim().slice(0, 72);
  return [
    {
      id: 'chat-kb',
      kind: 'search',
      text: activeProductName
        ? `Checking AuraTech catalog & specs for ${activeProductName}`
        : `Searching AuraTech catalog & support guides for "${trimmed || 'hardware query'}"`,
      sources: safeSources.length > 0 ? safeSources : undefined,
    },
    {
      id: 'chat-reply',
      kind: 'thought',
      text: 'Verifying live stock counts and BDT prices before drafting the answer.',
    },
  ];
}
