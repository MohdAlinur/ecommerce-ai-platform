import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatProductDescription,
  isSafeLinkUrl,
  resolveMediaUrl,
} from '../src/utils/safeFormat.ts';

test('formatProductDescription normalizes legacy box HTML without stripping spec operators', () => {
  const legacy = 'Fast charging (< 30min) with response < 10ms.\n\n<b>What is in the box?</b>\n<ul><li>Phone</li><li>USB-C Cable</li></ul>';
  const result = formatProductDescription(legacy);

  assert.match(result, /< 30min/);
  assert.match(result, /< 10ms/);
  assert.match(result, /What is in the box\?/);
  assert.match(result, /- Phone/);
  assert.match(result, /- USB-C Cable/);
  assert.doesNotMatch(result, /<\/?(?:b|ul|li|p|br)\b/i);
});

test('formatProductDescription keeps XSS payloads inert as plain text without executing HTML', () => {
  const payload = '<img src=x onerror=alert(1)> <script>alert("xss")</script> Safe text';
  const result = formatProductDescription(payload);
  assert.match(result, /Safe text/);
  assert.doesNotMatch(result, /<script/i);
  assert.doesNotMatch(result, /onerror\s*=/i);
});

test('isSafeLinkUrl allowlists relative paths, http, and https only', () => {
  assert.equal(isSafeLinkUrl('/product/42'), true);
  assert.equal(isSafeLinkUrl('https://auratech.example.com/specs'), true);
  assert.equal(isSafeLinkUrl('http://127.0.0.1:8000/media/a.jpg'), true);

  assert.equal(isSafeLinkUrl('javascript:alert(1)'), false);
  assert.equal(isSafeLinkUrl('  JaVaScRiPt:alert(1)'), false);
  assert.equal(isSafeLinkUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeLinkUrl('vbscript:msgbox(1)'), false);
  assert.equal(isSafeLinkUrl('//evil.example.com/phish'), false);
  assert.equal(isSafeLinkUrl('/\\evil.example.com/phish'), false);
  assert.equal(isSafeLinkUrl(''), false);
});

test('resolveMediaUrl handles absolute, blob, raster data, and relative media URLs cleanly', () => {
  assert.equal(resolveMediaUrl(null, 'http://127.0.0.1:8000/api'), '');
  assert.equal(resolveMediaUrl('', 'http://127.0.0.1:8000/api'), '');
  assert.equal(resolveMediaUrl('data:text/html,<script>alert(1)</script>', 'http://127.0.0.1:8000/api'), '');
  assert.equal(
    resolveMediaUrl('https://cdn.example.com/p.jpg', 'http://127.0.0.1:8000/api'),
    'https://cdn.example.com/p.jpg',
  );
  assert.equal(
    resolveMediaUrl('blob:http://localhost:3001/abc', 'http://127.0.0.1:8000/api'),
    'blob:http://localhost:3001/abc',
  );
  assert.equal(
    resolveMediaUrl('data:image/png;base64,AAAA', 'http://127.0.0.1:8000/api'),
    'data:image/png;base64,AAAA',
  );
  assert.equal(
    resolveMediaUrl('/media/avatars/a.jpg', 'http://127.0.0.1:8000/api'),
    'http://127.0.0.1:8000/media/avatars/a.jpg',
  );
  assert.equal(
    resolveMediaUrl('/media/avatars/a.jpg', 'https://api.example.com/api/'),
    'https://api.example.com/media/avatars/a.jpg',
  );
  assert.equal(
    resolveMediaUrl('/media/avatars/a.jpg', '/api'),
    '/media/avatars/a.jpg',
  );
});
