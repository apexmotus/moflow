/**
 * Application chapters (client portal redesign, phase 4).
 *
 *   node client-ui/scripts/test-chapters.mjs
 *
 * Covers the pure parts of Screens 4–7: every stored field has a slice (so the
 * regrouping loses nothing), per-chapter validity, the resume target, document
 * completeness (B1: a rejected-only type is not complete), the old purpose
 * labels, and the browser-side file checks. Same esbuild harness as
 * test-quote.mjs.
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
      export * from './src/features/applications/chapters';
      export * from './src/features/applications/requiredDocuments';
      export { step1Schema, step2Schema } from './src/features/applications/validation';
      export { normalisePurposeCategory, normalisePurposeText, LOAN_PURPOSES } from '../packages/domain/purposes';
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
const {
  FIELD_SLICE, chapterErrors, chapterOfField, firstIncomplete, applyField, chapterLabels,
  docState, requiredForSubmission, incompleteDocTypes, checkFile, sortByDocumentOrder,
  step1Schema, step2Schema, normalisePurposeCategory, normalisePurposeText, LOAN_PURPOSES,
} = mod.exports;

const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

const step1 = {
  businessName: 'Acme Fishing (Pty) Ltd',
  registrationNo: '2019/123456/07',
  industry: 'Seafood and Aquaculture',
  addressLine1: '1 Harbour Road',
  addressLine2: '',
  city: 'Gqeberha',
  province: 'Eastern Cape',
  country: 'South Africa',
  gender: 'Female',
  spatialType: 'Township',
  isDisabled: false,
  isHdp: true,
  isRural: false,
  isBlackWomenOwned: true,
  saCitizenshipPercentage: 100,
  isDirectorOperational: true,
  cipcRegistered: true,
  sarsTaxPin: '1234567890',
  insolventOrDebtReview: false,
};
const step2 = { monthlyRevenue: 120000, yearsInOperation: 3, monthsInOperation: null, numberOfEmployees: 8, bankName: 'Absa' };
const step3 = { requestedAmount: 250000, termMonths: 6, purpose: words(50), loanPurposeCategory: 'Working capital' };
const product = { minAmount: 100000, maxAmount: 2000000, minTermMonths: 1, maxTermMonths: 60 };
const data = (over = {}) => ({ step1, step2, step3, step4: null, step5: { termsAccepted: false }, ...over });
const doc = (docType, status = 'Uploaded') => ({ id: docType + status, applicationId: 'a', docType, storagePath: 'x/' + docType + '.pdf', status, uploadedBy: 'u', uploadedAt: '' });
const required = ['IDDocument', 'BankStatement'];
const allDocs = required.map((t) => doc(t));
const ctx = (over = {}) => ({ product, docs: allDocs, requiredTypes: required, ...over });
const fields = (issues) => issues.map((i) => i.field).sort();

console.log('--- field map ---');
const expectedKeys = [
  ...Object.keys(step1Schema.shape),
  ...Object.keys(step2Schema.shape),
  'purpose', 'loanPurposeCategory', 'requestedAmount', 'termMonths',
];
const missingKeys = expectedKeys.filter((k) => !FIELD_SLICE[k]);
eq('every step1/step2/step3 key has a slice', missingKeys, []);
eq('sarsTaxPin stays in step1', FIELD_SLICE.sarsTaxPin, 'step1');
eq('yearsInOperation stays in step2', FIELD_SLICE.yearsInOperation, 'step2');
eq('sarsTaxPin is shown on money', chapterOfField('sarsTaxPin'), 'money');
eq('numberOfEmployees is shown on business', chapterOfField('numberOfEmployees'), 'business');
eq('server "address" maps to business', chapterOfField('address'), 'business');
eq('unknown field maps nowhere', chapterOfField('mystery'), null);

const spatial = applyField(data({ step1: null }), 'spatialType', 'Rural');
eq('a field on an empty slice gets the slice defaults', [spatial.slice, spatial.next.country, spatial.next.gender], ['step1', 'South Africa', 'Prefer not to say']);
eq('spatialType Rural keeps isRural in step', spatial.next.isRural, true);
eq('editing one field keeps the others', applyField(data(), 'city', 'Durban').next.businessName, step1.businessName);

eq('chapter labels fall back', chapterLabels(undefined), { business: 'Business', money: 'Money', documents: 'Documents' });
eq('chapter labels from the tenant', chapterLabels([{ id: 'money', label: 'Funding' }]).money, 'Funding');

console.log('');
console.log('--- chapter validity ---');
eq('complete data has no errors anywhere', ['business', 'money', 'documents'].map((c) => chapterErrors(c, data(), ctx()).length), [0, 0, 0]);
const noStep2 = fields(chapterErrors('business', data({ step2: null }), ctx()));
check('business with empty step2 reports years and employees', noStep2.includes('yearsInOperation') && noStep2.includes('numberOfEmployees'), JSON.stringify(noStep2));
check('…but not revenue or bank (they are money)', !noStep2.includes('monthlyRevenue') && !noStep2.includes('bankName'), JSON.stringify(noStep2));
check('business ignores a missing tax pin', !fields(chapterErrors('business', data({ step1: { ...step1, sarsTaxPin: '' } }), ctx())).includes('sarsTaxPin'));

eq('money: 49 words is a purpose error', fields(chapterErrors('money', data({ step3: { ...step3, purpose: words(49) } }), ctx())), ['purpose']);
eq('money: 50 words is fine', chapterErrors('money', data(), ctx()), []);
eq('money: missing tax pin is a money error', fields(chapterErrors('money', data({ step1: { ...step1, sarsTaxPin: '' } }), ctx())), ['sarsTaxPin']);
eq('money: amount under the product minimum', fields(chapterErrors('money', data({ step3: { ...step3, requestedAmount: 90000 } }), ctx())), ['requestedAmount']);
eq('money: no product, no amount check', chapterErrors('money', data({ step3: { ...step3, requestedAmount: 90000 } }), ctx({ product: undefined })), []);
eq('documents: one missing type', fields(chapterErrors('documents', data(), ctx({ docs: [doc('IDDocument')] }))), ['BankStatement']);

console.log('');
console.log('--- first incomplete ---');
eq('empty step1 → business', firstIncomplete(data({ step1: null }), ctx()), 'business');
eq('business done, money not → money', firstIncomplete(data({ step3: { ...step3, purpose: '' } }), ctx()), 'money');
eq('only documents missing → documents', firstIncomplete(data(), ctx({ docs: [] })), 'documents');
eq('everything complete → review', firstIncomplete(data(), ctx()), 'review');

console.log('');
console.log('--- documents ---');
eq('no docs → missing', docState('IDDocument', [], []), 'missing');
eq('one Rejected → rejected', docState('IDDocument', [doc('IDDocument', 'Rejected')], []), 'rejected');
eq('Rejected + Pending → uploaded', docState('IDDocument', [doc('IDDocument', 'Rejected'), doc('IDDocument', 'Pending')], []), 'uploaded');
eq('in-flight upload → uploading', docState('IDDocument', [], [{ docType: 'IDDocument' }]), 'uploading');
eq('a failed upload is not uploading', docState('IDDocument', [], [{ docType: 'IDDocument', error: 'x' }]), 'missing');
eq('rejected-only is incomplete (B1)', incompleteDocTypes(['IDDocument'], [doc('IDDocument', 'Rejected')]), ['IDDocument']);

const reqs = [
  { docType: 'IDDocument', isRequired: true, allowsMultiple: false, requiredAtStatus: 'Submitted' },
  { docType: 'TradeReference', isRequired: false, allowsMultiple: false, requiredAtStatus: 'Submitted' },
  { docType: 'Financials', isRequired: true, allowsMultiple: false, requiredAtStatus: 'Approved' },
];
eq('requiredForSubmission keeps required Submitted rows only', requiredForSubmission(reqs).map((r) => r.docType), ['IDDocument']);
eq('sorted in DOCUMENT_TYPES order', sortByDocumentOrder([{ docType: 'TradeReference' }, { docType: 'Unknown' }, { docType: 'IDDocument' }]).map((r) => r.docType), ['IDDocument', 'TradeReference', 'Unknown']);

console.log('');
console.log('--- file checks ---');
eq('a PDF under 5 MB is fine', checkFile({ name: 'id.pdf', size: 1000, type: 'application/pdf' }), null);
eq('a .doc with no MIME type is fine', checkFile({ name: 'ref.DOC', size: 1000, type: '' }), null);
eq('a PNG is refused by name', checkFile({ name: 'scan.png', size: 1000, type: 'image/png' }), "scan.png isn't a PDF or Word document.");
eq('a .pdf with an image MIME type is refused', checkFile({ name: 'x.pdf', size: 1000, type: 'image/jpeg' }), "x.pdf isn't a PDF or Word document.");
eq('a 7 MB PDF is refused with its size', checkFile({ name: 'big.pdf', size: 7 * 1024 * 1024, type: 'application/pdf' }), 'big.pdf is 7.0 MB. The limit is 5 MB.');

console.log('');
console.log('--- purpose categories ---');
eq("'Exquipment purchase' → 'Equipment purchase'", normalisePurposeCategory('Exquipment purchase'), 'Equipment purchase');
eq("'working capital' → 'Working capital'", normalisePurposeCategory('working capital'), 'Working capital');
eq("'Purchase Order' → 'Purchase order'", normalisePurposeCategory('Purchase Order'), 'Purchase order');
eq('old short-contracts label → new wording', normalisePurposeCategory('Short contracts not greater than 3 years'), 'Short contracts of 3 years or less');
eq("'Something new' is kept", normalisePurposeCategory('Something new'), 'Something new');
eq('empty stays empty', normalisePurposeCategory(undefined), '');
eq('stored purpose text gets its prefix fixed', normalisePurposeText('Exquipment purchase: two trucks'), 'Equipment purchase: two trucks');
eq('purpose text without a prefix is untouched', normalisePurposeText('two trucks'), 'two trucks');
eq('11 purposes, none misspelt', [LOAN_PURPOSES.length, LOAN_PURPOSES.some((p) => /exquip/i.test(p))], [11, false]);

console.log('');
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
