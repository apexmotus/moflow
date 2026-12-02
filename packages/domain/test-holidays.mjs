/**
 * South African public holidays (client portal redesign, phase 2).
 *
 *   node packages/domain/test-holidays.mjs
 *
 * A wrong holiday moves every applicant's due date by a day. Vectors cover
 * Easter across years, the Sunday → Monday rule, Saturdays (no substitute),
 * and Christmas on a Sunday (no cascade to Tuesday).
 */
import { createRequire } from 'module';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, '../../client-ui/index.js'));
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
  check(name, actual === expected, `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

async function load(file) {
  const result = await build({
    entryPoints: [path.join(here, file)],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    logLevel: 'silent',
  });
  const mod = { exports: {} };
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, require);
  return mod.exports;
}

const { isPublicHoliday, publicHolidaysFor } = await load('holidays.ts');

const cases = [
  ['Good Friday 2026', '2026-04-03', true],
  ['Family Day 2026', '2026-04-06', true],
  ['Easter Sunday 2026 is not a listed holiday', '2026-04-05', false],
  ['Good Friday 2027', '2027-03-26', true],
  ['Family Day 2027', '2027-03-29', true],
  ['Good Friday 2028', '2028-04-14', true],
  ['Family Day 2028', '2028-04-17', true],
  ["Women's Day on a Sunday → Monday 2026-08-10", '2026-08-10', true],
  ['Human Rights Day on a Sunday → Monday 2027-03-22', '2027-03-22', true],
  ['Goodwill on a Sunday → Monday 2027-12-27', '2027-12-27', true],
  ['Heritage Day on a Sunday → Monday 2028-09-25', '2028-09-25', true],
  ['Saturday holiday, no substitute: 2026-03-23', '2026-03-23', false],
  ['Saturday holiday, no substitute: 2026-12-28', '2026-12-28', false],
  ['Saturday holiday, no substitute: 2028-01-03', '2028-01-03', false],
  ['Christmas 2033 on a Sunday: the 26th is a holiday', '2033-12-26', true],
  ['Christmas 2033 on a Sunday: the 27th is not', '2033-12-27', false],
  ['ordinary day', '2026-12-02', false],
];
for (const [name, date, expected] of cases) eq(name, isPublicHoliday(date), expected);

eq('2026 has 13 holidays (10 fixed, 2 Easter, 1 observed)', publicHolidaysFor(2026).size, 13);
eq('the cache returns the same map', publicHolidaysFor(2026), publicHolidaysFor(2026));

console.log('');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
