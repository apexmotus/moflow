/**
 * Tenant config tests (client portal redesign, phase 1 §4.4).
 *
 *   node packages/tenant-config/test-tenant-config.mjs
 *
 * Every registered tenant must parse, clear the contrast guard, and name only
 * status icons the ui-kit Icon component knows. The synthetic tenants check
 * that the guards actually refuse bad config — a guard that never fails is
 * indistinguishable from no guard.
 *
 * Same harness as test-resolution.mjs: esbuild borrowed from client-ui's
 * node_modules, no test framework.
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

// One bundle exposing everything under test. zod resolves from client-ui's
// node_modules, the same copy the apps bundle.
const result = await build({
  stdin: {
    contents: `
      export * from './index';
      export { tenantConfigSchema } from './schema';
      export { contrastRatio } from './contrast';
      export { ICON_NAMES } from '../ui-kit/components/iconNames';
    `,
    resolveDir: here,
    loader: 'ts',
  },
  nodePaths: [path.join(here, '../../client-ui/node_modules')],
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  logLevel: 'silent',
});

const mod = { exports: {} };
new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, require);
const { TENANTS, tenantConfigSchema, contrastRatio, ICON_NAMES, resolveTenantById, assertNoDomainCollisions } = mod.exports;

const issuesOf = (r) => (r.success ? '' : r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));

console.log('--- every tenant parses ---');
for (const t of TENANTS) {
  const r = tenantConfigSchema.safeParse(t);
  check(`${t.id} passes tenantConfigSchema`, r.success, issuesOf(r));
}

console.log('');
console.log('--- contrast ---');
const moflow = TENANTS.find((t) => t.id === 'moflow');
check('moflow is registered', Boolean(moflow));
const onWhite = contrastRatio(moflow.color.brand[800], '#FFFFFF');
check('moflow brand-800 on white >= 4.5:1', onWhite >= 4.5, onWhite.toFixed(2));
check('moflow brand-800 on white is about 9.4:1', Math.abs(onWhite - 9.4) < 0.3, onWhite.toFixed(2));
const onBrand = contrastRatio(moflow.color.brandOn, moflow.color.brand[800]);
check('moflow brandOn on brand-800 >= 4.5:1', onBrand >= 4.5, onBrand.toFixed(2));
check('contrastRatio is symmetric', contrastRatio('#000000', '#FFFFFF') === contrastRatio('#FFFFFF', '#000000'));
check('black on white is 21:1', Math.abs(contrastRatio('#000000', '#FFFFFF') - 21) < 1e-9);

const clone = (t) => JSON.parse(JSON.stringify(t));
const mentions = (r, text) => !r.success && r.error.issues.some((i) => i.message.includes(text));

const pale = clone(moflow);
pale.id = 'synthetic-pale';
pale.color.brand[800] = '#9BC4A6';
const paleResult = tenantConfigSchema.safeParse(pale);
check('a pale brand-800 fails with a contrast issue', mentions(paleResult, 'below 4.5:1'), issuesOf(paleResult) || 'parsed');
check('the contrast issue names the tenant and the colour',
  mentions(paleResult, 'synthetic-pale') && mentions(paleResult, '#9BC4A6'));

const tokenOn = clone(moflow);
tokenOn.color.brandOn = 'inherit';
check('a non-hex brandOn fails', mentions(tenantConfigSchema.safeParse(tokenOn), 'brandOn must be a hex colour'));

console.log('');
console.log('--- chapters ---');
const withReview = clone(moflow);
withReview.wizard.chapters[2].steps.push('review');
check("a chapter containing 'review' fails", mentions(tenantConfigSchema.safeParse(withReview), "'review'"));

const twice = clone(moflow);
twice.wizard.chapters[0].steps.push('financials');
check('a step in two chapters fails', mentions(tenantConfigSchema.safeParse(twice), 'more than one chapter'));

const unknownStep = clone(moflow);
unknownStep.wizard.steps = ['businessProfile', 'financials', 'loanDetails', 'review'];
check('a chapter step missing from wizard.steps fails', mentions(tenantConfigSchema.safeParse(unknownStep), 'not in wizard.steps'));

const noChapters = clone(moflow);
delete noChapters.wizard.chapters;
check('chapters are optional', tenantConfigSchema.safeParse(noChapters).success);

console.log('');
console.log('--- status icons ---');
for (const t of TENANTS) {
  const unknown = Object.entries(t.color.status)
    .filter(([, token]) => !(token.icon in ICON_NAMES))
    .map(([status, token]) => `${status}=${token.icon}`);
  check(`${t.id} names only known status icons`, unknown.length === 0, unknown.join(', '));
}

console.log('');
console.log('--- status pill contrast ---');
// Pills are 13px bold: normal-size text, so 4.5:1 (spec §10). A semantic
// token ('surface-1') has no fixed colour here, so only hex pairs are checked.
const HEX = /^#[0-9A-Fa-f]{6}$/;
for (const t of TENANTS) {
  for (const [status, token] of Object.entries(t.color.status)) {
    if (!HEX.test(token.fg) || !HEX.test(token.bg)) continue;
    const ratio = contrastRatio(token.fg, token.bg);
    check(`${t.id} ${status} pill is at least 4.5:1`, ratio >= 4.5, ratio.toFixed(2));
  }
}

console.log('');
console.log('--- registry ---');
check("resolveTenantById('moflow') returns moflow", resolveTenantById('moflow')?.id === 'moflow');
check('no two tenants share a domain', (() => { try { assertNoDomainCollisions(); return true; } catch { return false; } })());

console.log('');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
