import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenizeChatIcons } from '../src/utils/chatIcons.ts';

test('tokenizeChatIcons maps Unicode emojis and [icon:*] tokens to typed icon names without leaving raw emojis', () => {
  const parts = tokenizeChatIcons('🌐 Web Verdict (GSMArena/Reddit): ✅ In stock · ৳5,000+ · বাংলা');
  const iconNames = parts.filter((p) => p.type === 'icon').map((p) => p.name);
  const textCombined = parts
    .filter((p) => p.type === 'text')
    .map((p) => p.value)
    .join('');

  assert.deepEqual(iconNames, ['globe', 'check']);
  assert.ok(textCombined.includes('Web Verdict (GSMArena/Reddit):'));
  assert.ok(textCombined.includes('৳5,000+'));
  assert.ok(textCombined.includes('বাংলা'));
  assert.equal(/\p{Extended_Pictographic}/u.test(textCombined), false);
});

test('tokenizeChatIcons parses semantic [icon:globe] markers and strips unknown pictographs safely', () => {
  const parts = tokenizeChatIcons('[icon:globe] Community Pick 🚀 ৳31,999 → Fast delivery');
  const iconNames = parts.filter((p) => p.type === 'icon').map((p) => p.name);
  const textCombined = parts
    .filter((p) => p.type === 'text')
    .map((p) => p.value)
    .join('');

  assert.deepEqual(iconNames, ['globe']);
  assert.ok(textCombined.includes('৳31,999 → Fast delivery'));
  assert.equal(/\p{Extended_Pictographic}/u.test(textCombined), false);
});

test('tokenizeChatIcons preserves © ® ™ symbols and consumes emoji skin-tone modifiers cleanly', () => {
  const parts = tokenizeChatIcons('© 2026 AuraTech™ Brand® — Great phone 👍🏽!');
  const iconNames = parts.filter((p) => p.type === 'icon').map((p) => p.name);
  const textCombined = parts
    .filter((p) => p.type === 'text')
    .map((p) => p.value)
    .join('');

  assert.deepEqual(iconNames, ['thumbs-up']);
  assert.ok(textCombined.includes('© 2026 AuraTech™ Brand®'));
  assert.equal(textCombined.includes('🏽'), false);
});
