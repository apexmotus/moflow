/**
 * The 5-business-day clock (client portal redesign, phase 2; plan README §6.1).
 *
 *   node packages/domain/test-sla.mjs
 *
 * Timestamps are 08:00 SAST (06:00Z) unless the case is about time zones, and
 * `now` is always passed explicitly. Case numbers match the plan's table.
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

const { slaClock, slaTone, slaLabel, formatDueDate, businessDaysBetween, addBusinessDays, toSastDate } = await load('sla.ts');

const at = (date) => `${date}T06:00:00Z`;
const now = (date) => new Date(`${date}T10:00:00Z`);
const h = (...rows) => rows.map(([toStatus, date]) => ({ toStatus, changedAt: date.includes('T') ? date : at(date) }));

function expect(name, clock, fields) {
  for (const [k, v] of Object.entries(fields)) eq(`${name}: ${k}`, clock[k], v);
}

console.log('--- primitives ---');
eq('businessDaysBetween excludes the start', businessDaysBetween('2026-11-02', '2026-11-03'), 1);
eq('businessDaysBetween reversed range is 0', businessDaysBetween('2026-11-09', '2026-11-02'), 0);
eq('addBusinessDays skips the weekend', addBusinessDays('2026-11-06', 1), '2026-11-09');
eq('toSastDate rolls 22:30Z into the next day', toSastDate('2026-11-02T22:30:00Z'), '2026-11-03');
eq('formatDueDate is DD/MM/YYYY', formatDueDate('2026-11-09'), '09/11/2026');

console.log('');
console.log('--- clock ---');
expect('1 no Submitted row', slaClock(h(['Draft', '2026-11-02']), now('2026-11-05')), { state: 'n/a', dueAt: null });

const sub = h(['Draft', '2026-11-01'], ['Submitted', '2026-11-02']);
const c2 = slaClock(sub, now('2026-11-02'));
expect('2 submitted today', c2, { state: 'running', elapsedBusinessDays: 0, dueAt: '2026-11-09', daysLeft: 5 });
const c3 = slaClock(sub, now('2026-11-09'));
expect('3 due today', c3, { state: 'running', elapsedBusinessDays: 5, daysLeft: 0 });
const c4 = slaClock(sub, now('2026-11-10'));
expect('4 one day over', c4, { state: 'overdue', daysOver: 1 });

expect('5 Saturday start', slaClock(h(['Submitted', '2026-11-07']), now('2026-11-09')), { elapsedBusinessDays: 1 });
expect("6 Women's Day observed Monday", slaClock(h(['Submitted', '2026-08-06']), now('2026-08-11')), { elapsedBusinessDays: 2 });

const info = h(['Submitted', '2026-11-02'], ['InfoRequested', '2026-11-03'], ['Screening', '2026-11-05']);
const c7 = slaClock(info, now('2026-11-05'));
expect('7 client pause, resumed', c7, { state: 'running', pausedBusinessDays: 2, elapsedBusinessDays: 1, dueAt: '2026-11-11' });
const c8 = slaClock(info.slice(0, 2), now('2026-11-04'));
expect('8 still waiting on client', c8, { state: 'paused', pauseReason: 'client', pausedBusinessDays: 1 });

expect('9 paused and back the same day', slaClock(h(
  ['Submitted', '2026-11-02'], ['InfoRequested', '2026-11-03T06:00:00Z'], ['Screening', '2026-11-03T10:00:00Z'],
), now('2026-11-05')), { pausedBusinessDays: 0, dueAt: '2026-11-09' });

expect('10 two pauses (1 + 2)', slaClock(h(
  ['Submitted', '2026-11-02'], ['InfoRequested', '2026-11-03'], ['Screening', '2026-11-04'],
  ['InfoRequested', '2026-11-05'], ['Screening', '2026-11-09'],
), now('2026-11-09')), { pausedBusinessDays: 3, dueAt: '2026-11-12' });

const board = h(['Submitted', '2026-11-04'], ['Screening', '2026-11-05'], ['Evaluation', '2026-11-06'],
  ['Approved', '2026-11-09'], ['BoardApproved', '2026-11-16']);
expect('11 board pause (admin QA 7)', slaClock(board, now('2026-11-16')),
  { state: 'running', pausedBusinessDays: 5, elapsedBusinessDays: 3, dueAt: '2026-11-18' });
const c12 = slaClock(board.slice(0, 4), now('2026-11-12'));
expect('12 waiting for board', c12, { state: 'paused', pauseReason: 'board' });

const paid = (date) => h(['Submitted', '2026-11-02'], ['Screening', '2026-11-03'], ['Approved', '2026-11-04'],
  ['BoardApproved', '2026-11-04T12:00:00Z'], ['Contracting', '2026-11-05'], ['Disbursed', date], ['InRepayment', '2026-11-20']);
const c13 = slaClock(paid('2026-11-09'), now('2026-11-25'));
expect('13 paid out on the due date', c13, { state: 'met', dueAt: '2026-11-09', elapsedBusinessDays: 5 });
eq('13 clock is frozen after payout', slaClock(paid('2026-11-09'), now('2026-12-15')).elapsedBusinessDays, 5);
expect('14 paid out 2 days late', slaClock(paid('2026-11-11'), now('2026-11-25')), { state: 'missed', daysOver: 2 });

expect('15 rejected', slaClock(h(['Submitted', '2026-11-02'], ['Rejected', '2026-11-04']), now('2026-11-05')),
  { state: 'n/a', dueAt: null, startedAt: at('2026-11-02') });

expect('16 00:30 SAST counts as the next day', slaClock(h(['Submitted', '2026-11-02T22:30:00Z']), now('2026-11-03')),
  { elapsedBusinessDays: 0, dueAt: '2026-11-10' });

const shuffled = [info[2], info[0], info[1]];
check('17 order of rows does not matter',
  JSON.stringify(slaClock(shuffled, now('2026-11-05'))) === JSON.stringify(c7));

expect('18 InRepayment without a Disbursed row', slaClock(h(['Submitted', '2026-11-02'], ['InRepayment', '2026-11-20']), now('2026-11-25')),
  { state: 'n/a' });

expect('bad timestamps are skipped, not thrown', slaClock([{ toStatus: 'Submitted', changedAt: 'nope' }, ...sub], now('2026-11-02')),
  { state: 'running', dueAt: '2026-11-09' });
// TODO(QA6): admin QA 6 ("submitted Friday, paused Tue–Wed, paid out the following Wednesday")
// once the PO confirms the exact timestamps and whether it is met or missed.

console.log('');
console.log('--- labels and tones ---');
eq('label case 2', slaLabel(c2), 'Day 0 of 5');
eq('label case 4 (singular)', slaLabel(c4), '1 day over');
eq('label case 8', slaLabel(c8), 'Paused · waiting on client');
eq('label case 12', slaLabel(c12), 'Paused · waiting for board');
eq('tone case 2', slaTone(c2), 'verified');
eq('tone case 3 (≤ 1 day left)', slaTone(c3), 'pending');
eq('tone case 4', slaTone(c4), 'rejected');
eq('tone case 8', slaTone(c8), 'missing');
const none = slaClock([], now('2026-11-02'));
eq('n/a has no tone', slaTone(none), null);
eq('n/a has no label', slaLabel(none), null);

console.log('');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
