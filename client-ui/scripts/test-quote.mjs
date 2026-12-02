/**
 * Public-flow rules (client portal redesign, phase 3).
 *
 *   node client-ui/scripts/test-quote.mjs
 *
 * Covers the pieces of Screens 1–3 that are pure: amount grouping and the
 * caret, term chips from product limits, the amount range messages, the
 * ?next= guard on sign-in (an open redirect if wrong), and the pending-quote
 * handover through localStorage. Same esbuild harness as test-credit-quote.mjs.
 */
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../index.js'));
const { build } = require('esbuild');

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed++;
    console.log(`ok     | ${name}`);
  } else {
    failed++;
    console.log(`NOT OK | ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function eq(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

const result = await build({
  stdin: {
    contents: `
      export * from './src/features/quote/quoteRules';
      export { safeNext } from './src/lib/safeNext';
      export { savePendingQuote, takePendingQuote } from './src/lib/pendingQuote';
      export { formatGroups, caretAfterDigits } from '../packages/ui-kit/components/MoneyField';
    `,
    resolveDir: path.join(here, '..'),
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  logLevel: 'silent',
  jsx: 'automatic',
  // pendingQuote.ts reaches the API client, which reads Vite's env at import.
  define: { 'import.meta.env': '{}' },
  external: ['react', 'react/jsx-runtime', 'react-dom', 'react-router-dom', '@tanstack/react-query', '@supabase/supabase-js'],
});

const stubRequire = (specifier) => {
  if (specifier === 'react') return { forwardRef: (fn) => fn, createContext: () => ({}) };
  if (['react/jsx-runtime', 'react-dom', 'react-router-dom', '@tanstack/react-query'].includes(specifier)) return {};
  if (specifier === '@supabase/supabase-js') return { createClient: () => ({ auth: {} }) };
  return require(specifier);
};

const mod = { exports: {} };
new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, stubRequire);
const { formatGroups, caretAfterDigits, termOptions, validateAmount, allYes, allAnswered, safeNext, savePendingQuote, takePendingQuote } = mod.exports;

console.log('--- amount display ---');
eq('250000 → 250 000', formatGroups('250000'), '250 000');
eq('2000000 → 2 000 000', formatGroups('2000000'), '2 000 000');
eq('empty stays empty', formatGroups(''), '');
eq('caret after the 4th digit of 250 000', caretAfterDigits('250 000', 4), 5);

console.log('');
console.log('--- term chips ---');
eq('product 1–60 → all six', termOptions({ minTermMonths: 1, maxTermMonths: 60 }), [6, 12, 24, 36, 48, 60]);
eq('product 1–36 → up to 36', termOptions({ minTermMonths: 1, maxTermMonths: 36 }), [6, 12, 24, 36]);
eq('product 12–24 → 12, 24', termOptions({ minTermMonths: 12, maxTermMonths: 24 }), [12, 24]);

console.log('');
console.log('--- amount range ---');
const product = { minAmount: 100000, maxAmount: 2000000 };
eq('90 000 is below the minimum', validateAmount(90000, product), { ok: false, message: 'The minimum is R 100 000' });
eq('2 000 001 is above the maximum', validateAmount(2000001, product), { ok: false, message: 'The maximum is R 2 000 000' });
eq('250 000 is fine', validateAmount(250000, product), { ok: true });
eq('the minimum itself is fine', validateAmount(100000, product), { ok: true });
eq('empty asks for an amount', validateAmount(null, product), { ok: false, message: 'Enter an amount' });

console.log('');
console.log('--- eligibility ---');
check('all yes qualifies', allYes({ ownership: true, compliance: true, impact: true }));
check('one no does not', !allYes({ ownership: true, compliance: false, impact: true }));
check('two of three is not all answered', !allAnswered({ ownership: true, impact: false }));
check('a no still counts as answered', allAnswered({ ownership: false, compliance: false, impact: false }));

console.log('');
console.log('--- safeNext ---');
eq('a same-site path passes', safeNext('/apply/business'), '/apply/business');
eq('protocol-relative is refused', safeNext('//evil.com'), '/apply');
eq('an absolute URL is refused', safeNext('https://evil.com'), '/apply');
eq('a backslash trick is refused', safeNext('/\\evil.com'), '/apply');
eq('null falls back', safeNext(null), '/apply');

console.log('');
console.log('--- pending quote ---');
const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) };
};
const store = memory();
const q = { amount: 250000, term: 6, eligibility: { ownership: true, compliance: true, impact: true }, consentAt: '2026-12-01T08:00:00Z' };
savePendingQuote(q, store);
const taken = takePendingQuote(7, store);
eq('returns the saved quote', taken && { amount: taken.amount, term: taken.term, eligibility: taken.eligibility }, { amount: 250000, term: 6, eligibility: q.eligibility });
eq('then it is gone', takePendingQuote(7, store), null);

savePendingQuote(q, store);
const eightDaysOn = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
eq('older than 7 days is dropped', takePendingQuote(7, store, eightDaysOn), null);
eq('and removed even when dropped', store.getItem('moflow_pending_quote'), null);

store.setItem('moflow_pending_quote', '{not json');
eq('garbage is ignored, not thrown', takePendingQuote(7, store), null);

console.log('');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
