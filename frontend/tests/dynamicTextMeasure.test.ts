import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { computeMeasuredTokens } from '../src/utils/dynamicTextMeasure.ts';

const DYNAMIC_TEXT_PATH = resolve(import.meta.dirname, '../src/components/kokonutui/dynamic-text.tsx');

test('computeMeasuredTokens preserves sub-pixel floating-point x positions and skips spaces', () => {
  const text = 'Verified hardware';
  const chars = Array.from(text);
  let cursor = 100.25;
  const cells = chars.map((char) => {
    const width = char === 'i' ? 2.65 : char === 'f' ? 3.85 : char === ' ' ? 3.2 : 6.4;
    const cell = {
      rectLeft: cursor,
      offsetLeft: Math.round(cursor - 100.25),
    };
    cursor += width;
    return cell;
  });

  const totalWidth = cursor - 100.25;
  const result = computeMeasuredTokens(chars, cells, {
    rectLeft: 100.25,
    rectWidth: totalWidth,
    offsetWidth: Math.round(totalWidth),
  });

  assert.equal(result.tokens.length, chars.filter((c) => c.trim() !== '').length);
  assert.ok(Math.abs(result.width - totalWidth) < 0.001);

  // Confirm f -> i -> e strictly advance with sub-pixel precision (no ligature overlap)
  const fToken = result.tokens[4];
  const iToken = result.tokens[5];
  const eToken = result.tokens[6];
  assert.equal(fToken.char, 'f');
  assert.equal(iToken.char, 'i');
  assert.equal(eToken.char, 'e');
  assert.ok(iToken.x > fToken.x, 'i must sit to the right of f');
  assert.ok(eToken.x > iToken.x, 'e must sit to the right of i');
  assert.ok(Math.abs((iToken.x - fToken.x) - 3.85) < 0.001);
  assert.ok(Math.abs((eToken.x - iToken.x) - 2.65) < 0.001);
});

test('computeMeasuredTokens normalizes CSS transform scaleX (including subtle 0.97 scale)', () => {
  const chars = ['O', 'f', 'f', 'i'];
  const scaleX = 0.8;
  const localXs = [0, 8.5, 12.2, 15.9];
  const localWidth = 18.6;
  const cells = localXs.map((lx) => ({
    rectLeft: 50 + lx * scaleX,
    offsetLeft: Math.round(lx),
  }));

  const result = computeMeasuredTokens(chars, cells, {
    rectLeft: 50,
    rectWidth: localWidth * scaleX,
    offsetWidth: localWidth,
  });

  assert.ok(Math.abs(result.width - localWidth) < 0.01);
  localXs.forEach((lx, idx) => {
    assert.ok(Math.abs(result.tokens[idx].x - lx) < 0.01);
  });

  // Subtle 0.97 scale on 32px container (delta 0.96px > 0.51px rounding threshold)
  const subtleScale = 0.97;
  const subtleResult = computeMeasuredTokens(
    ['A', 'B'],
    [
      { rectLeft: 10, offsetLeft: 0 },
      { rectLeft: 10 + 16 * subtleScale, offsetLeft: 16 },
    ],
    { rectLeft: 10, rectWidth: 32 * subtleScale, offsetWidth: 32 },
  );
  assert.ok(Math.abs(subtleResult.width - 32) < 0.01);
  assert.ok(Math.abs(subtleResult.tokens[1].x - 16) < 0.01);
});

test('computeMeasuredTokens preserves RTL descending coordinates, handles multi-digit slots, fallback, and display:none', () => {
  // RTL descending rects
  const rtlChars = ['ا', 'ب'];
  const rtlResult = computeMeasuredTokens(
    rtlChars,
    [
      { rectLeft: 20, offsetLeft: 20 },
      { rectLeft: 12, offsetLeft: 12 },
    ],
    { rectLeft: 10, rectWidth: 16, offsetWidth: 16 },
  );
  assert.equal(rtlResult.tokens[0].x, 10);
  assert.equal(rtlResult.tokens[1].x, 2);

  // Fallback to offsetLeft/offsetWidth + right-to-left multi-digit slot numbering ("1200" -> 3, 2, 1, 0)
  const fallbackChars = ['৳', '1', '2', '0', '0'];
  const fallbackResult = computeMeasuredTokens(
    fallbackChars,
    [
      { rectLeft: 0, offsetLeft: 0 },
      { rectLeft: 0, offsetLeft: 8 },
      { rectLeft: 0, offsetLeft: 15 },
      { rectLeft: 0, offsetLeft: 22 },
      { rectLeft: 0, offsetLeft: 29 },
    ],
    { rectLeft: 0, rectWidth: 0, offsetWidth: 36 },
  );
  assert.equal(fallbackResult.width, 36);
  assert.equal(fallbackResult.tokens.length, 5);
  assert.equal(fallbackResult.tokens[0].digit, false);
  assert.deepEqual(
    fallbackResult.tokens.filter((t) => t.digit).map((t) => t.slot),
    [3, 2, 1, 0],
  );

  // display: none (both rectWidth and offsetWidth are 0)
  const hiddenResult = computeMeasuredTokens(
    ['A', 'B'],
    [
      { rectLeft: 0, offsetLeft: 0 },
      { rectLeft: 0, offsetLeft: 0 },
    ],
    { rectLeft: 0, rectWidth: 0, offsetWidth: 0 },
  );
  assert.equal(hiddenResult.width, 0);
  assert.deepEqual(hiddenResult.tokens, []);
});

test('DynamicText isolates measure & fallback cells against ligatures and keeps non-travel glyphs synced on place()', () => {
  const source = readFileSync(DYNAMIC_TEXT_PATH, 'utf8');
  assert.match(source, /no-ligatures/, 'DynamicText must disable OpenType ligatures via no-ligatures');
  const cellMatches = source.match(/inline-block whitespace-pre align-top/g) || [];
  assert.ok(cellMatches.length >= 2, 'Both measureRef and fallback cells must use inline-block whitespace-pre align-top');
  assert.match(
    source,
    /g\.phase !== "travel"/,
    'MorphEngine.place() must sync g.x for drop, roll, fade, and rest phases',
  );
});
