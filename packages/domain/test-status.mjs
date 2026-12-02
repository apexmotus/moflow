/**
 * Phase model and client status copy (client portal redesign, phase 2).
 *
 *   node packages/domain/test-status.mjs
 *
 * Every status needs a phase, a sentence and a heading: a missing key renders
 * as "undefined" on the applicant's hub. Same esbuild harness as test-pricing.mjs.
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

const { PHASES, PHASE_OF_STATUS, CLIENT_STATUS_COPY, CLIENT_STATUS_HEADING, SLA_LINE_COPY, isTerminal } = await load('status.ts');

const statuses = Object.keys(PHASE_OF_STATUS).sort();
const same = (a, b) => JSON.stringify(Object.keys(a).sort()) === JSON.stringify(b);

console.log('--- coverage ---');
eq('13 statuses have a phase', statuses.length, 13);
check('CLIENT_STATUS_COPY has exactly the same keys', same(CLIENT_STATUS_COPY, statuses));
check('CLIENT_STATUS_HEADING has exactly the same keys', same(CLIENT_STATUS_HEADING, statuses));
check('every phase is one of PHASES', Object.values(PHASE_OF_STATUS).every((p) => PHASES.includes(p)));
check('every sentence and heading is non-empty',
  statuses.every((s) => CLIENT_STATUS_COPY[s].sentence && CLIENT_STATUS_HEADING[s]));

console.log('');
console.log('--- specifics ---');
eq('InfoRequested is the only pending tone', Object.entries(CLIENT_STATUS_COPY).filter(([, c]) => c.tone === 'pending').map(([s]) => s).join(), 'InfoRequested');
eq('Rejected has no phase (an outcome)', CLIENT_STATUS_COPY.Rejected.phase, null);
check('copy phase matches PHASE_OF_STATUS except Rejected',
  statuses.filter((s) => s !== 'Rejected').every((s) => CLIENT_STATUS_COPY[s].phase === PHASE_OF_STATUS[s]));
check('Rejected and Closed are terminal', isTerminal('Rejected') && isTerminal('Closed'));
check('InRepayment is not terminal', !isTerminal('InRepayment'));
check('SLA running line names the due date', SLA_LINE_COPY.running('09/11/2026').includes('by 09/11/2026'));

console.log('');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
