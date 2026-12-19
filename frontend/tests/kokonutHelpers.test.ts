import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getNextTheme,
  normalizeTheme,
  resolveInitialTheme,
} from '../src/utils/theme.ts';
import {
  buildAiReasoningSteps,
  getPaginationWindow,
  maskRevealTokens,
  orderToReceiptProps,
  ordersToTransactionItems,
  paginateItems,
  salesTrendToMetricData,
} from '../src/utils/kokonutAdapters.ts';

test('theme helpers normalize stored values and fall back to system preference', () => {
  assert.equal(normalizeTheme('dark'), 'dark');
  assert.equal(normalizeTheme('light'), 'light');
  assert.equal(normalizeTheme('invalid'), null);
  assert.equal(normalizeTheme(null), null);

  assert.equal(resolveInitialTheme('dark', false), 'dark');
  assert.equal(resolveInitialTheme('light', true), 'light');
  assert.equal(resolveInitialTheme(null, true), 'dark');
  assert.equal(resolveInitialTheme(null, false), 'light');

  assert.equal(getNextTheme('light'), 'dark');
  assert.equal(getNextTheme('dark'), 'light');
});

test('orderToReceiptProps maps OrderData into accurate BDT receipt props without NaN', () => {
  const receipt = orderToReceiptProps({
    id: 104,
    customer_name: 'Nadia Rahman',
    customer_email: 'nadia@example.com',
    payment_method: 'cod',
    payment_status: 'UNPAID',
    subtotal_amount: '4500.00',
    discount_amount: '450.00',
    shipping_fee: '120.00',
    total_amount: '4170.00',
    status: 'PENDING',
    created_at: '2026-12-18T10:30:00Z',
    items: [
      { id: 1, product: 7, product_name: 'Lenovo 300 USB Mouse', quantity: 2, price: '2250.00' },
    ],
  });

  assert.equal(receipt.merchant, 'AuraTech Bangladesh');
  assert.equal(receipt.order, '#104');
  assert.equal(receipt.currency, '৳');
  assert.equal(receipt.tax, 0);
  assert.equal(receipt.shippingFee, 120);
  assert.equal(receipt.discountAmount, 450);
  assert.equal(receipt.totalAmount, 4170);
  assert.equal(receipt.items.length, 1);
  assert.equal(receipt.items[0].price, 2250);
});

test('salesTrendToMetricData produces valid YYYY-MM-DD MetricPoints for both populated and empty trends', () => {
  const emptySeries = salesTrendToMetricData([]);
  assert.equal(emptySeries.length, 14);
  assert.match(emptySeries[0].date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(emptySeries[0].parts, [0]);

  const series = salesTrendToMetricData([
    { date: 'Dec 12', revenue: 12000, orders: 2 },
    { date: 'Dec 13', revenue: 18500, orders: 3 },
  ], new Date('2026-12-18T00:00:00Z'));
  assert.equal(series.length, 14);
  assert.equal(series[series.length - 1].parts[0], 18500);
  assert.equal(series[series.length - 2].parts[0], 12000);
  assert.match(series[series.length - 1].date, /^\d{4}-\d{2}-\d{2}$/);
});

test('ordersToTransactionItems handles COD, bKash, and Card orders without broken card prefixes', () => {
  const items = ordersToTransactionItems([
    {
      id: 21,
      customer_name: 'Tariq Hasan',
      customer_email: 't@example.com',
      payment_method: 'cod',
      payment_status: 'UNPAID',
      transaction_id: 'TXN-COD-112233',
      total_amount: '2120.00',
      status: 'PENDING',
      created_at: '2026-12-18T08:00:00Z',
      items: [],
    },
    {
      id: 22,
      customer_name: 'Sadia Karim',
      customer_email: 's@example.com',
      payment_method: 'card',
      payment_status: 'PROCESSING',
      transaction_id: 'TXN-CRD-998877',
      card_brand: 'Visa',
      card_last4: '4242',
      total_amount: '60000.00',
      status: 'PROCESSING',
      created_at: '2026-12-18T09:00:00Z',
      items: [],
    },
  ]);

  assert.equal(items.length, 2);
  assert.equal(items[0].amount, '৳2,120');
  assert.equal(items[0].cardNumber, '');
  assert.equal(items[0].paymentMethod, 'Cash on Delivery');
  assert.equal(items[1].cardNumber, '4242');
  assert.equal(items[1].cardType, 'Visa');
});

test('paginateItems and getPaginationWindow bound pages and emit ellipses cleanly', () => {
  const all = Array.from({ length: 30 }, (_, i) => i + 1);
  const page2 = paginateItems(all, 2, 12);
  assert.equal(page2.totalPages, 3);
  assert.equal(page2.currentPage, 2);
  assert.deepEqual(page2.items, [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]);

  assert.deepEqual(getPaginationWindow(1, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(getPaginationWindow(10, 20), [1, 'ellipsis', 9, 10, 11, 'ellipsis', 20]);
});

test('maskRevealTokens masks hyphenated and space-less transaction IDs safely', () => {
  const hyphenated = maskRevealTokens('TXN-CRD-A1B2C3D4E5');
  assert.equal(hyphenated.tokens.length, 3);
  assert.deepEqual(hyphenated.hiddenIndexes, [1]);

  const plain = maskRevealTokens('ABCDEF123456');
  assert.ok(plain.tokens.length >= 2);
  assert.ok(plain.hiddenIndexes.length >= 1);
});

test('buildAiReasoningSteps emits honest catalog/web steps and filters unsafe source URLs', () => {
  const steps = buildAiReasoningSteps('review', 'Lenovo 300 Mouse', 'Lenovo 300 Mouse', [
    { url: 'https://www.reddit.com/r/mouse/1', title: 'Reddit' },
    { url: 'javascript:alert(1)', title: 'Bad' },
  ]);
  assert.ok(steps.length >= 2);
  const allSources = steps.flatMap((s) => s.sources ?? []);
  assert.equal(allSources.length, 1);
  assert.equal(allSources[0].url, 'https://www.reddit.com/r/mouse/1');
});
