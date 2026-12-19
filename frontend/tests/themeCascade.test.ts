import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { THEME_STORAGE_KEY } from '../src/utils/theme.ts';

const FRONTEND_ROOT = resolve(import.meta.dirname, '..');
const INDEX_CSS_PATH = resolve(FRONTEND_ROOT, 'src/index.css');
const INDEX_HTML_PATH = resolve(FRONTEND_ROOT, 'index.html');

interface CssRule {
  selectors: string[];
  vars: Record<string, string>;
}

function stripCssComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function parseTopLevelVarRules(css: string): CssRule[] {
  const clean = stripCssComments(css);
  const rules: CssRule[] = [];
  let depth = 0;
  let selectorBuf = '';
  let bodyBuf = '';
  let inAtBlock = false;
  let atDepth = 0;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '{') {
      if (depth === 0) {
        const trimmed = selectorBuf.trim();
        if (trimmed.startsWith('@')) {
          inAtBlock = true;
          atDepth = 1;
        } else {
          bodyBuf = '';
        }
      } else if (inAtBlock) {
        atDepth += 1;
      }
      depth += 1;
    } else if (ch === '}') {
      depth -= 1;
      if (inAtBlock) {
        atDepth -= 1;
        if (atDepth === 0) {
          inAtBlock = false;
          selectorBuf = '';
        }
      } else if (depth === 0) {
        const selectors = selectorBuf
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        const vars: Record<string, string> = {};
        const varRegex = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/g;
        let match: RegExpExecArray | null;
        while ((match = varRegex.exec(bodyBuf)) !== null) {
          vars[match[1]] = match[2].trim();
        }
        if (selectors.length > 0 && Object.keys(vars).length > 0) {
          rules.push({ selectors, vars });
        }
        selectorBuf = '';
        bodyBuf = '';
      }
    } else if (ch === ';' && depth === 0) {
      selectorBuf = '';
    } else if (depth === 0) {
      selectorBuf += ch;
    } else if (!inAtBlock && depth === 1) {
      bodyBuf += ch;
    }
  }
  return rules;
}

function selectorMatchesDarkModernHtml(selector: string): boolean {
  if (/[\s>+~]/.test(selector)) return false;
  const remaining = selector
    .replace(/:root/g, '')
    .replace(/^html(?=[.[:#]|$)/, '')
    .replace(/\[data-theme=(?:"modern"|'modern'|modern)\]/g, '')
    .replace(/\.dark/g, '');
  return remaining === '';
}

function selectorSpecificity(selector: string): [number, number, number] {
  const ids = (selector.match(/#[a-zA-Z0-9_-]+/g) || []).length;
  const classes = (selector.match(/\.[a-zA-Z0-9_-]+/g) || []).length;
  const attrs = (selector.match(/\[[^\]]+\]/g) || []).length;
  const pseudos = (selector.match(/:[a-zA-Z0-9_-]+/g) || []).length;
  const elements = /^html(?=[.[:#]|$)/.test(selector) ? 1 : 0;
  return [ids, classes + attrs + pseudos, elements];
}

function compareSpec(a: [number, number, number], b: [number, number, number]): number {
  if (a[0] !== b[0]) return a[0] - b[0];
  if (a[1] !== b[1]) return a[1] - b[1];
  return a[2] - b[2];
}

function resolveVarsForDarkModernHtml(rules: CssRule[]): Record<string, string> {
  const winners: Record<string, { spec: [number, number, number]; order: number; value: string }> = {};
  let order = 0;

  for (const rule of rules) {
    for (const sel of rule.selectors) {
      order += 1;
      if (!selectorMatchesDarkModernHtml(sel)) continue;
      const spec = selectorSpecificity(sel);
      for (const [key, value] of Object.entries(rule.vars)) {
        const prev = winners[key];
        if (!prev || compareSpec(spec, prev.spec) >= 0) {
          winners[key] = { spec, order, value };
        }
      }
    }
  }

  return Object.fromEntries(Object.entries(winners).map(([k, v]) => [k, v.value]));
}

test('dark theme tokens win over light tokens on <html lang="en" data-theme="modern" class="dark">', () => {
  const css = readFileSync(INDEX_CSS_PATH, 'utf8');
  const html = readFileSync(INDEX_HTML_PATH, 'utf8');

  assert.match(html, /<html[^>]*data-theme="modern"/, 'index.html should keep data-theme="modern"');
  assert.match(
    css,
    /@custom-variant\s+dark\s+\(&:where\(\.dark,\s*\.dark\s*\*\)\);/,
    'Tailwind v4 @custom-variant dark must be declared',
  );

  const rules = parseTopLevelVarRules(css);
  const lightRule = rules.find((r) => r.selectors.includes(':root'));
  const darkRule = rules.find((r) => r.selectors.some((s) => s.includes('.dark') && selectorMatchesDarkModernHtml(s)));
  assert.ok(lightRule, 'Expected a :root light token block');
  assert.ok(darkRule, 'Expected a .dark token block');

  // Guard against bare [data-theme="modern"] light rules that would lock ProductCard in light mode
  assert.equal(
    rules.some((r) => r.selectors.some((s) => s === '[data-theme="modern"]')),
    false,
    'Bare [data-theme="modern"] token rule must not exist',
  );
  assert.ok(
    html.includes(`'${THEME_STORAGE_KEY}'`),
    `index.html pre-paint theme script must use THEME_STORAGE_KEY (${THEME_STORAGE_KEY})`,
  );

  const lightKeys = Object.keys(lightRule.vars).sort();
  const darkKeys = Object.keys(darkRule.vars).sort();
  assert.deepEqual(darkKeys, lightKeys, 'Dark theme block must define every light theme custom property');

  const resolvedDark = resolveVarsForDarkModernHtml(rules);
  assert.equal(resolvedDark['--astryx-ground'], darkRule.vars['--astryx-ground']);
  assert.equal(resolvedDark['--astryx-surface'], darkRule.vars['--astryx-surface']);
  assert.equal(resolvedDark['--astryx-ink'], darkRule.vars['--astryx-ink']);
  assert.equal(resolvedDark['--background'], darkRule.vars['--background']);
  assert.equal(resolvedDark['--foreground'], darkRule.vars['--foreground']);
  assert.notEqual(
    resolvedDark['--astryx-ground'],
    lightRule.vars['--astryx-ground'],
    'Dark mode background must not remain stuck on light ground color',
  );
});

test('index.css defines View Transition theme reveal layers and no-ligatures utility', () => {
  const css = stripCssComments(readFileSync(INDEX_CSS_PATH, 'utf8'));

  assert.match(css, /html\[data-theme-reveal\]::view-transition-old\(root\)\s*\{[^}]*z-index:\s*1;/);
  assert.match(css, /html\[data-theme-reveal\]::view-transition-new\(root\)\s*\{[^}]*z-index:\s*2;/);
  assert.match(css, /html\[data-theme-reveal\]\s*\*[\s\S]*?transition:\s*none\s*!important;/);
  assert.match(css, /\.no-ligatures\s*\{[^}]*font-variant-ligatures:\s*none;[^}]*font-feature-settings:\s*"liga"\s*0,\s*"clig"\s*0,\s*"dlig"\s*0,\s*"calt"\s*0;/);
});
