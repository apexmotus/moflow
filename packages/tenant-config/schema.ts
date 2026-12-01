import { z } from 'zod';
import { contrastRatio, isHex } from './contrast';

// Plain TypeScript, imported via relative paths from client-ui/admin-ui —
// deliberately not a workspace package yet. See platform-architecture-design.md
// Phase 4 for when this becomes a real pnpm workspace member; introducing that
// now would require reconfiguring both live Vercel projects' Root Directory
// settings, which isn't safe to bundle into this pass.
//
// Only a subset of tenants actually populate every field below today (see
// tenants/prdf.ts) — colors, logo, the eligibility checklist, feature flags,
// and wizard step order are wired into the apps. type/density/motion and the
// full copy dictionary exist in this schema because tenants/kgolo.ts already
// defines them, but most of client-ui/admin-ui's copy remains inline JSX for
// now; that extraction is deliberately deferred, not done partially and
// silently.

const hexColor = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/, 'Expected a 6-digit hex color, e.g. #1E40AF');

// 'inherit' and semantic tokens like 'surface-1' are allowed alongside real
// hex values — kgolo.tenant.ts uses both ('surface: inherit', 'bg: surface-1').
const colorValue = z.union([hexColor, z.string().min(1)]);

const statusTokenSchema = z.object({
  fg: colorValue,
  bg: colorValue,
  icon: z.string().min(1),
});

const colorSchema = z.object({
  brand: z.object({
    50: hexColor,
    100: hexColor,
    200: hexColor,
    400: hexColor,
    600: hexColor,
    800: hexColor,
    900: hexColor,
  }),
  brandOn: colorValue,
  surface: colorValue,
  /** Page background. Optional; the theme falls back to the Grove sand (#F5F1EA). */
  ground: hexColor.optional(),
  status: z.object({
    verified: statusTokenSchema,
    pending: statusTokenSchema,
    rejected: statusTokenSchema,
    missing: statusTokenSchema,
  }),
});

const breakpointPair = <T extends z.ZodTypeAny>(shape: T) =>
  z.object({ mobile: shape, desktop: shape });

const radiusValuesSchema = z.object({
  control: z.number().nonnegative(),
  card: z.number().nonnegative(),
  pill: z.number().nonnegative(),
});

const typeScaleValuesSchema = z.object({
  caption: z.number().positive(),
  body: z.number().positive(),
  subheading: z.number().positive(),
  heading: z.number().positive(),
  title: z.number().positive(),
});

const typeSchema = z.object({
  sans: z.string().min(1),
  headingFamily: z.string().min(1),
  weights: z.object({
    regular: z.number().int().min(100).max(900),
    medium: z.number().int().min(100).max(900),
  }),
  scale: breakpointPair(typeScaleValuesSchema),
  lineHeight: z.object({
    tight: z.number().positive(),
    body: z.number().positive(),
  }),
});

const densityValuesSchema = z.object({
  gapRow: z.number().nonnegative(),
  padControl: z.string().min(1),
  padCard: z.string().min(1),
  padSection: z.string().min(1),
});

const motionSchema = z.object({
  wizardTransition: z.enum(['slide', 'fade', 'none']),
  durationMs: z.object({
    fast: z.number().nonnegative(),
    base: z.number().nonnegative(),
  }),
  easing: z.string().min(1),
  respectReducedMotion: z.boolean(),
});

// Feature flags switch existing shared functionality on/off — they never
// create new behaviour. Anything not listed here is not configurable and
// must not be branched on in a component.
const featuresSchema = z.object({
  impactFields: z.boolean(),
  eligibilitySelfCheck: z.boolean(),
  nonFinancialSupport: z.boolean(),
  inAppNotifications: z.boolean(),
});

// Closed set — matches client-core's known wizard steps exactly. A tenant
// listing a step name outside this enum fails validation at build time
// rather than silently falling back to something.
const wizardStepId = z.enum(['businessProfile', 'financials', 'loanDetails', 'documents', 'review']);

// Optional grouping of steps into the application's chapters (client portal
// redesign spec §7.2). 'review' is always the final screen, outside the
// chapters — enforced in tenantConfigSchema's refinement below, which can see
// `steps` as well.
const wizardChapterSchema = z.object({
  id: z.enum(['business', 'money', 'documents']),
  label: z.string().min(1),
  steps: z.array(wizardStepId).min(1),
});

const wizardSchema = z.object({
  steps: z.array(wizardStepId).min(1),
  chapters: z.array(wizardChapterSchema).optional(),
  screensPerStep: z.number().int().positive(),
  showStepCounter: z.boolean(),
});

// Eligibility checklist — moved from client-ui/src/pages/EligibilityCheckPage.tsx's
// hardcoded CRITERIA object, which was already shaped almost exactly like this.
// The intro line lives in `copy['eligibility.intro']`, not here, since
// tenants/kgolo.ts already defines it there — no need for two homes for the
// same string.
// `question`/`help` drive the yes/no questions on /check (redesign spec
// Screen 2). Optional: a tenant without them keeps the full checklist there.
const eligibilitySectionSchema = z.object({
  label: z.string().min(1),
  question: z.string().min(1).optional(),
  help: z.string().min(1).optional(),
  items: z.array(z.string().min(1)).min(1),
});

const eligibilitySchema = z.object({
  impact: eligibilitySectionSchema,
  ownership: eligibilitySectionSchema,
  compliance: eligibilitySectionSchema,
});

export const tenantConfigSchema = z.object({
  id: z.string().min(1),
  displayName: z.string().min(1),
  tagline: z.string().min(1),
  locale: z.string().min(1),
  currency: z.string().length(3),
  /** Public-path to the tenant's logo image, e.g. "/prdf-logo.png" — the file itself still lives in each app's own public/ directory. */
  logoPath: z.string().min(1),

  /**
   * Hostnames this tenant is served on, e.g. ['apply.prdf.co.za', 'prdf-lms.vercel.app'].
   *
   * The frontends resolve their tenant from window.location.hostname at
   * runtime rather than being built per tenant, so this is what makes one
   * Vercel project able to serve every client. Adding a client becomes: add a
   * config entry, add the domain in Vercel, point DNS — no new project, no
   * rebuild.
   *
   * Must not overlap between tenants; the registry refuses to resolve an
   * ambiguous hostname rather than picking one.
   */
  domains: z.array(z.string().min(1)).default([]),

  color: colorSchema,
  radius: breakpointPair(radiusValuesSchema),
  type: typeSchema,
  density: breakpointPair(densityValuesSchema),
  motion: motionSchema,

  // Flat dictionary, same keys across every tenant — a tenant renders its own
  // wording for a key, components never branch on tenant id to pick copy.
  // Deliberately not exhaustive yet; see file header comment.
  copy: z.record(z.string(), z.string()),

  features: featuresSchema,
  wizard: wizardSchema,
  eligibility: eligibilitySchema,
}).superRefine((cfg, ctx) => {
  // Chapters: each step in at most one chapter, never 'review', and only
  // steps the tenant actually runs.
  const chapters = cfg.wizard.chapters ?? [];
  const seen = new Set<string>();
  chapters.forEach((chapter, i) => {
    chapter.steps.forEach((step, j) => {
      const path = ['wizard', 'chapters', i, 'steps', j];
      if (step === 'review') {
        ctx.addIssue({ code: 'custom', path, message: `${cfg.id}: 'review' is the final screen and can't sit in a chapter` });
      } else if (seen.has(step)) {
        ctx.addIssue({ code: 'custom', path, message: `${cfg.id}: step '${step}' appears in more than one chapter` });
      } else if (!cfg.wizard.steps.includes(step)) {
        ctx.addIssue({ code: 'custom', path, message: `${cfg.id}: chapter step '${step}' is not in wizard.steps` });
      }
      seen.add(step);
    });
  });

  // Contrast guard (redesign spec §4.4): brand-800 carries white text on
  // buttons and is the link colour on white, so both must clear WCAG AA.
  const brand800 = cfg.color.brand[800];
  const onWhite = contrastRatio(brand800, '#FFFFFF');
  if (onWhite < 4.5) {
    ctx.addIssue({
      code: 'custom',
      path: ['color', 'brand', 800],
      message: `${cfg.id}: brand-800 ${brand800} on #FFFFFF is ${onWhite.toFixed(2)}:1, below 4.5:1`,
    });
  }
  if (!isHex(cfg.color.brandOn)) {
    ctx.addIssue({
      code: 'custom',
      path: ['color', 'brandOn'],
      message: `${cfg.id}: brandOn must be a hex colour for the contrast guard (got '${cfg.color.brandOn}')`,
    });
  } else {
    const onBrand = contrastRatio(cfg.color.brandOn, brand800);
    if (onBrand < 4.5) {
      ctx.addIssue({
        code: 'custom',
        path: ['color', 'brandOn'],
        message: `${cfg.id}: brandOn ${cfg.color.brandOn} on brand-800 ${brand800} is ${onBrand.toFixed(2)}:1, below 4.5:1`,
      });
    }
  }
});

export type TenantConfig = z.infer<typeof tenantConfigSchema>;

export function parseTenantConfig(config: unknown): TenantConfig {
  return tenantConfigSchema.parse(config);
}
