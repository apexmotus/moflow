/**
 * MoneyField's pure helpers (client portal redesign, phase 1 §4.8).
 *
 *   node packages/ui-kit/test-money-field.mjs
 *
 * MoneyField groups digits WHILE typing, which NumericInput refuses to do
 * because reformatting moves the caret. These helpers are how it puts the
 * caret back; if they are off by one, every keystroke in the amount field
 * jumps the cursor. Same harness as test-numeric-input.mjs: esbuild from
 * client-ui's node_modules, React stubbed out.
 */
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../../client-ui/index.js'));
const { build } = require('esbuild');

let passed = 0;
let failed = 0;

function eq(name, actual, expected) {
  if (Object.is(actual, expected)) {
    passed++;
    console.log(`ok     | ${name}`);
  } else {
    failed++;
    console.log(`NOT OK | ${name} — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const result = await build({
  entryPoints: [path.join(here, 'components/MoneyField.tsx')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  logLevel: 'silent',
  jsx: 'automatic',
  external: ['react', 'react/jsx-runtime', 'react-router-dom'],
});

// The component is built at import time (forwardRef), but never rendered.
const stubRequire = (specifier) => {
  if (specifier === 'react') return { forwardRef: (fn) => fn };
  if (specifier === 'react/jsx-runtime' || specifier === 'react-router-dom') return {};
  return require(specifier);
};

const mod = { exports: {} };
new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, stubRequire);
const { formatGroups, caretAfterDigits, normaliseDigits } = mod.exports;

console.log('--- formatGroups ---');
eq('empty', formatGroups(''), '');
eq('3 digits', formatGroups('250'), '250');
eq('4 digits', formatGroups('2500'), '2 500');
eq('250000 shows 250 000 (spec Screen 1)', formatGroups('250000'), '250 000');
eq('7 digits', formatGroups('2000000'), '2 000 000');
eq('regular space, not NBSP', formatGroups('1000').charCodeAt(1), 32);

console.log('');
console.log('--- caretAfterDigits ---');
eq('0 digits → start', caretAfterDigits('250 000', 0), 0);
eq('after 3rd digit, before the separator', caretAfterDigits('250 000', 3), 3);
eq('after 4th digit skips the separator', caretAfterDigits('250 000', 4), 5);
eq('after all digits → end', caretAfterDigits('250 000', 6), 7);
eq('more digits than exist → end', caretAfterDigits('250', 9), 3);
eq('typing the 4th digit at the end of "250" lands after it', caretAfterDigits(formatGroups('2500'), 4), 5);
eq('inserting in the middle of "1 000" keeps place', caretAfterDigits(formatGroups('10500'), 2), 2);

console.log('');
console.log('--- normaliseDigits ---');
eq('strips separators', normaliseDigits('250 000'), '250000');
eq('strips letters and R', normaliseDigits('R 1a2b3'), '123');
eq('drops leading zeros', normaliseDigits('000250'), '250');
eq('keeps a lone zero', normaliseDigits('0'), '0');
eq('empty stays empty', normaliseDigits(''), '');

console.log('');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
