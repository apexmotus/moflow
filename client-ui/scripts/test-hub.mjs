/**
 * My funding hub and notifications (client portal redesign, phase 5).
 *
 *   node client-ui/scripts/test-hub.mjs
 *
 * Covers hubModel (variant, needs, the 5-day line, activity labels) and
 * notificationCopy (payload wording, phase collapsing), and loanModel (loan
 * and instalment pills, next payment). The rules that matter
 * most: a staff task never reaches the client, and no internal status name is
 * ever shown. Same esbuild harness as test-chapters.mjs.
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
      export * from './src/features/hub/hubModel';
      export * from './src/features/notifications/notificationCopy';
      export { checkFile, docFileName } from './src/features/applications/requiredDocuments';
      export * from './src/features/loans/loanModel';
      export { SLA_LINE_COPY } from '../packages/domain/status';
    `,
    resolveDir: path.join(here, '..'),
    loader: 'ts',
  },
  bundle: true,
  write: false,
  format: 'cjs',
  platform: 'node',
  logLevel: 'silent',
  define: { 'import.meta.env': '{}' },
  external: ['react', 'react/jsx-runtime'],
});

const mod = { exports: {} };
new Function('module', 'exports', 'require', result.outputFiles[0].text)(mod, mod.exports, require);
const { buildHub, pickDefault, appLabel, activityRows, describeNotification, collapseNotifications, checkFile, docFileName, loanPill, instalmentPill, nextPayment, SLA_LINE_COPY } = mod.exports;

const STATUSES = ['Draft', 'Submitted', 'Screening', 'DueDiligence', 'Evaluation', 'InfoRequested', 'Approved', 'BoardApproved', 'Contracting', 'Disbursed', 'InRepayment', 'Closed', 'Rejected'];
// Wednesday 2 December 2026, 10:00 SAST.
const NOW = new Date('2026-12-02T08:00:00Z');
const ME = 'user-me';
const at = (iso) => `${iso}T08:00:00Z`;
const app = (status, over = {}) => ({ id: 'a1', clientId: 'c1', requestedAmount: 250000, termMonths: 6, purpose: 'Working capital: stock for summer', status, createdAt: at('2026-11-20'), submittedAt: at('2026-11-25'), ...over });
const h = (toStatus, date, note = null) => ({ id: `${toStatus}-${date}`, applicationId: 'a1', fromStatus: null, toStatus, changedBy: 'x', changedAt: at(date), note });
const hub = (status, over = {}) => buildHub({ app: app(status), userId: ME, now: NOW, history: [h('Submitted', '2026-11-30')], ...over });

console.log('--- variants (seeded scenarios) ---');
eq('client.none → none', buildHub({ app: null, userId: ME, now: NOW }).variant, 'none');
eq('client.draft → draft', hub('Draft').variant, 'draft');
eq('client.submitted → inProgress', hub('Submitted').variant, 'inProgress');
eq('client.info → inProgress', hub('InfoRequested').variant, 'inProgress');
eq('client.board → inProgress', hub('BoardApproved').variant, 'inProgress');
eq('client.overdue → inProgress', hub('Evaluation').variant, 'inProgress');
eq('client.loan (InRepayment + loanId) → loan', hub('InRepayment', { detail: { ...app('InRepayment'), loanId: 'l1' } }).variant, 'loan');
eq('Disbursed without a loanId → inProgress', hub('Disbursed', { detail: app('Disbursed') }).variant, 'inProgress');
eq('client.rejected → rejected', hub('Rejected').variant, 'rejected');
eq('Assess is phase 1', hub('DueDiligence').phaseIndex, 1);
eq('rejected has no phase', hub('Rejected').phaseIndex, null);
eq('rejection reason from the latest Rejected note', hub('Rejected', { history: [h('Submitted', '2026-11-20'), h('Rejected', '2026-11-27', 'Turnover below the minimum')] }).rejectionReason, 'Turnover below the minimum');

console.log('');
console.log('--- choosing the application ---');
const apps = [
  app('Rejected', { id: 'old', createdAt: at('2026-12-01') }),
  app('Screening', { id: 'live', createdAt: at('2026-11-10') }),
  app('Draft', { id: 'draft', createdAt: at('2026-11-01') }),
];
eq('newest unfinished wins over a newer rejection', pickDefault(apps, null).id, 'live');
eq('a submitted case wins over a newer draft', pickDefault([app('Draft', { id: 'newdraft', createdAt: at('2026-12-01') }), app('Screening', { id: 'sub', createdAt: at('2026-11-01') })], null).id, 'sub');
eq('only a draft and a rejection → the draft', pickDefault([app('Rejected', { id: 'r', createdAt: at('2026-12-01') }), app('Draft', { id: 'd', createdAt: at('2026-11-01') })], null).id, 'd');
eq('?app= picks that one', pickDefault(apps, 'draft').id, 'draft');
eq('?app= of someone else is ignored', pickDefault(apps, 'nope').id, 'live');
eq('all finished → newest', pickDefault([apps[0], app('Closed', { id: 'c', createdAt: at('2026-01-01') })], null).id, 'old');
eq('no apps → null', pickDefault([], null), null);
eq('switcher label', appLabel(app('Screening', { purpose: 'Exquipment purchase: trucks', requestedAmount: 1250000 })), 'Equipment purchase · R 1 250 000');
eq('label without a category', appLabel(app('Screening', { purpose: '' })), 'Application · R 250 000');

console.log('');
console.log('--- what we need from you ---');
const req = (id, docType, over = {}) => ({ id, applicationId: 'a1', docType, customName: null, details: null, fileType: 'any', status: 'Pending', requestedBy: 's', requestedAt: at('2026-11-30'), fulfilledDocumentId: null, fulfilledAt: null, cancelledAt: null, ...over });
const doc = (docType, status) => ({ id: docType + status, applicationId: 'a1', docType, storagePath: 'p', status, uploadedBy: 'u', uploadedAt: '' });
const task = (id, title, assignedTo, status = 'Open') => ({ id, applicationId: 'a1', title, status, assignedTo, dueDate: null });
const info = hub('InfoRequested', {
  requests: [req('r1', 'BankStatement', { details: 'Please send October too' }), req('r2', 'Other', { customName: 'Lease agreement', status: 'Fulfilled' })],
  docs: [doc('TaxClearance', 'Rejected'), doc('BankStatement', 'Rejected'), doc('IDDocument', 'Verified')],
  tasks: [task('t1', 'Info requested from applicant: Please send your 2025 AFS', ME), task('t2', 'Check CIPC record', 'staff-1'), task('t3', 'Old question', ME, 'Completed')],
});
eq('client.info: request, rejected doc, question (in that order)', info.needs.map((n) => n.kind), ['request', 'rejectedDoc', 'question']);
eq('request carries its details', [info.needs[0].title, info.needs[0].note], ['Bank Statements (last 3 months)', 'Please send October too']);
eq('a rejected type with a pending request shows once', info.needs.filter((n) => n.title.startsWith('Bank')).length, 1);
eq('question prefix stripped', info.needs[2].note, 'Please send your 2025 AFS');
check('a staff task is never shown', !JSON.stringify(info.needs).includes('CIPC record'));
const anyStaff = STATUSES.filter((s) => s !== 'Draft').some((s) => hub(s, { tasks: [task('t', 'Staff only', 'staff-1')] }).needs.some((n) => n.kind === 'question'));
check('…for any status', !anyStaff);
eq('empty question → InfoRequested note', hub('InfoRequested', { tasks: [task('t', 'Info requested from applicant: ', ME)], history: [h('Submitted', '2026-11-25'), h('InfoRequested', '2026-11-30', 'Send the lease')] }).needs[0].note, 'Send the lease');
eq('legacy InfoRequested, nothing to act on → notice', hub('InfoRequested').needs.map((n) => [n.kind, n.action]), [['notice', 'none']]);
eq('nothing outstanding → no needs', hub('Screening').needs, []);
eq('Other request uses the custom name', hub('Screening', { requests: [req('r', 'Other', { customName: 'Lease agreement' })] }).needs[0].title, 'Lease agreement');

const reqs = ['IDDocument', 'BankStatement'].map((t) => ({ docType: t, isRequired: true, allowsMultiple: false, requiredAtStatus: 'Submitted' }));
const draft = hub('Draft', { required: reqs, docs: [doc('IDDocument', 'Uploaded')], detail: { ...app('Draft'), draftState: {} } });
eq('draft: chapters and the missing documents as one item', draft.needs.map((n) => [n.id, n.title]), [['chapter-business', 'Finish the Business chapter'], ['chapter-money', 'Finish the Money chapter'], ['missing-docs', 'Add your Bank Statements (last 3 months)']]);
eq('draft: 0 of 3 chapters done', draft.chaptersDone, 0);
eq('draft has no SLA line', draft.slaLine, null);

console.log('');
console.log('--- the 5-day line ---');
eq('running: due 5 business days after submitting', hub('Screening', { history: [h('Submitted', '2026-11-30'), h('Screening', '2026-12-01')] }).slaLine, { text: SLA_LINE_COPY.running('07/12/2026'), tone: 'neutral' });
eq('overdue', hub('Evaluation', { history: [h('Submitted', '2026-11-20'), h('Evaluation', '2026-11-23')] }).slaLine, { text: SLA_LINE_COPY.overdue(), tone: 'neutral' });
eq('paused for the client', hub('InfoRequested', { history: [h('Submitted', '2026-11-30'), h('InfoRequested', '2026-12-01')] }).slaLine, { text: SLA_LINE_COPY.pausedClient(), tone: 'pending' });
eq('paused for the board', hub('Approved', { history: [h('Submitted', '2026-11-30'), h('Approved', '2026-12-01')] }).slaLine, { text: SLA_LINE_COPY.pausedBoard(), tone: 'neutral' });
eq('met (paid out) → hidden', hub('Disbursed', { history: [h('Submitted', '2026-11-30'), h('Disbursed', '2026-12-01')] }).slaLine, null);
eq('no history yet → hidden', hub('Screening', { history: undefined }).slaLine, null);

console.log('');
console.log('--- activity ---');
const all = STATUSES.map((s, i) => h(s, `2026-11-${String(i + 1).padStart(2, '0')}`));
const rows = activityRows(all);
const internal = ['Draft', 'DueDiligence', 'InfoRequested', 'BoardApproved', 'InRepayment', 'Screening', 'Evaluation', 'Contracting', 'Submitted', 'Disbursed', 'Closed', 'Rejected'];
const leaked = rows.flatMap((r) => [r.label, r.phase]).filter((t) => internal.includes(t));
eq('no raw status names in activity', leaked, []);
eq('Approved then BoardApproved shows once', rows.filter((r) => r.label === 'Approved').length, 1);
eq('newest first', rows[0].label, 'Decision made');
eq('dates are readable', activityRows([h('Submitted', '2026-11-30')])[0].date, '30 November 2026');

console.log('');
console.log('--- notifications ---');
const note = (id, type, payload, createdAt, extra = {}) => ({ id, userId: ME, channel: 'InApp', type, title: 'Application status updated', message: `Application status changed to ${payload?.status}.`, status: 'Sent', createdAt, sentAt: null, readAt: null, payload: payload ? JSON.stringify(payload) : null, ...extra });
const sc = (id, appId, status, t) => note(id, 'ApplicationStatusChanged', { applicationId: appId, status, note: null }, t);
const collapsed = collapseNotifications([sc('1', 'A', 'Screening', '2026-11-01T08:00:00Z'), sc('2', 'A', 'DueDiligence', '2026-11-02T08:00:00Z'), sc('3', 'A', 'Evaluation', '2026-11-03T08:00:00Z')]);
eq('Screening, DueDiligence, Evaluation → one Assess row', collapsed.map((r) => [r.title, r.ids.length]), [['Assess', 3]]);
eq('…showing the newest sentence', collapsed[0].body, "We're assessing your application.");
eq('…linking to that application', collapsed[0].to, '/home?app=A');
eq('different apps stay separate', collapseNotifications([sc('1', 'A', 'Approved', '2026-11-02T08:00:00Z'), sc('2', 'B', 'Screening', '2026-11-01T08:00:00Z')]).map((r) => r.title), ['Decide', 'Assess']);
eq('Rejected reads as Decision', describeNotification(sc('1', 'A', 'Rejected', '2026-11-01T08:00:00Z')).title, 'Decision');
check('no stored message leaks a status name', !JSON.stringify(collapseNotifications(STATUSES.map((s, i) => sc(String(i), 'A' + i, s, `2026-11-${String(i + 1).padStart(2, '0')}T08:00:00Z`)))).match(/DueDiligence|InfoRequested|BoardApproved|InRepayment|changed to/));
eq('document request with details', describeNotification(note('d', 'DocumentRequested', { applicationId: 'A', docType: 'Other', customName: 'Lease agreement', details: 'Signed copy' }, '2026-11-01T08:00:00Z')), { title: 'We need a document', body: 'Lease agreement: Signed copy', to: '/home?app=A' });
eq('stale follow-up goes to the application', describeNotification(note('s', 'StaleApplicationFollowUp', null, '2026-11-01T08:00:00Z')).to, '/apply');
eq('unknown type falls back to its own text', describeNotification(note('u', 'Something', null, '2026-11-01T08:00:00Z', { title: 'Hello', message: 'World' })), { title: 'Hello', body: 'World', to: '/home' });
eq('bad payload JSON does not throw', describeNotification(note('b', 'ApplicationStatusChanged', null, '2026-11-01T08:00:00Z', { payload: '{bad' })).title, 'Application update');

console.log('');
console.log('--- request file type ---');
eq('a pdf request refuses a .docx', checkFile({ name: 'a.docx', size: 10, type: '' }, 'pdf'), "a.docx isn't a PDF file. This request needs a PDF.");
eq('a pdf request takes a .pdf', checkFile({ name: 'a.PDF', size: 10, type: 'application/pdf' }, 'pdf'), null);
eq("'any' takes Word", checkFile({ name: 'a.docx', size: 10, type: '' }, 'any'), null);

console.log('');
console.log('--- loans ---');
const LOAN_NOW = new Date(2026, 11, 3, 10, 0, 0);
const inst = (no, dueDate, status, dueTotal = 1000, paidAmount = 0) => ({ id: 'i' + no, installmentNo: no, dueDate, duePrincipal: 0, dueInterest: 0, dueTotal, paidAmount, status, paidAt: null });
eq('active loan reads Active', loanPill('InRepayment', [inst(1, '2026-12-10', 'Pending')], LOAN_NOW), { tone: 'verified', label: 'Active' });
eq('being paid out', loanPill('PendingDisbursement', [], LOAN_NOW), { tone: 'missing', label: 'Being paid out' });
eq('repaid', loanPill('Closed', [inst(1, '2026-01-01', 'Pending')], LOAN_NOW), { tone: 'verified', label: 'Repaid' });
eq('an unpaid past instalment is overdue', loanPill('InRepayment', [inst(1, '2026-12-02', 'Pending')], LOAN_NOW), { tone: 'rejected', label: 'Payment overdue' });
eq('due today is not overdue yet', instalmentPill(inst(1, '2026-12-03', 'Pending'), LOAN_NOW), { tone: 'missing', label: 'Pending' });
eq('paid instalment', instalmentPill(inst(1, '2026-01-01', 'Paid'), LOAN_NOW), { tone: 'verified', label: 'Paid' });
eq('overdue instalment', instalmentPill(inst(1, '2026-11-30T00:00:00Z', 'Pending'), LOAN_NOW), { tone: 'rejected', label: 'Overdue' });
eq('next payment is the first unpaid, net of part-payment', nextPayment([inst(2, '2027-01-10', 'Pending'), inst(1, '2026-12-10', 'Pending', 1000, 400), inst(0, '2026-11-10', 'Paid')]), { amount: 600, dueDate: '2026-12-10' });
eq('nothing due once all paid', nextPayment([inst(1, '2026-12-10', 'Paid')]), null);
eq('file name loses the storage prefix', docFileName('app/123/0f8fad5b-d9cb-469f-a165-70867728950e-Bank statement.pdf'), 'Bank statement.pdf');

console.log('');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
