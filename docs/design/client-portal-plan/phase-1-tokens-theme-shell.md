# Phase 1: Tokens, theme, base components, navigation

**Goal:** the moflow tenant exists and renders in Grove on **every existing page**. Fonts are cleaned up, theme wiring covers type, radius and density, the base ui-kit components exist, and the signed-in navigation is the new sidebar and tab bar. **No flow changes**: the same pages and routes as before, just restyled shells.
**Depends on:** phase 0.
**Spec:** §4 (tokens), §5 (global rules), §7.3 (navigation), §9 (components, first batch), §10 (accessibility).
**PR title:** `feat(theme): Grove tenant, theme wiring, ui-kit base components, new client navigation`

---

## 1. Outcome

- `VITE_TENANT_ID=moflow` renders client-ui in Grove (sand ground, forest-green actions, Plus Jakarta Sans). `VITE_TENANT_ID=prdf` renders the same pages with PRDF colours.
- admin-ui picks up tenant colours through the legacy variable names. Its layout doesn't change in this phase.
- Signed-in client pages show a **left sidebar at ≥ 768px** and a **bottom tab bar below 768px**, each with 3 items. The blue top bar is gone.
- `packages/ui-kit` has `Icon`, `Button`, `TextField`, `MoneyField`, `SelectField`, `TextArea`, `StatusPill`, `StickyFooter`, `BottomSheet`, `TabBar`, `Sidebar` and `PublicHeader`, all styled from tokens.
- CI fails if any tenant config breaks the schema, fails the contrast guard, or names an unknown status icon.

## 2. Before you start

- Phase 0's §5 facts are recorded. Switch your `.env.local` to `VITE_TENANT_ID=moflow` once step 4.3 is done.
- Read `packages/tenant-config/schema.ts`, `tenants/prdf.ts`, `tenants/kgolo.ts`, `client-ui/src/lib/applyTenantTheme.ts`, `client-ui/src/main.tsx`, `client-ui/src/app/layout/*`, and `packages/ui-kit/components/NumericInput.tsx` (its header comment explains why it only groups digits when unfocused; `MoneyField` has to handle that differently).
- Ask design for the moflow logo. Until it arrives, use a text wordmark (`displayName` in brand-800, 800 weight) rendered by `PublicHeader` and `Sidebar` when the logo fails to load.

## 3. Files

| Action | Path | Purpose |
|---|---|---|
| New | `packages/tenant-config/tenants/moflow.ts` | Grove tenant |
| Edit | `packages/tenant-config/schema.ts` | Optional fields, chapters refinement, contrast guard |
| Edit | `packages/tenant-config/index.ts` | Register moflow |
| New | `packages/tenant-config/contrast.ts` | WCAG contrast helper (pure) |
| New | `packages/tenant-config/test-tenant-config.mjs` | Parse every tenant, contrast, icon names |
| New | `packages/ui-kit/theme/applyTenantTheme.ts` | One theme writer for both apps |
| Edit | `client-ui/src/lib/applyTenantTheme.ts`, `admin-ui/src/lib/applyTenantTheme.ts` | One-line re-exports |
| New | `packages/ui-kit/styles/base.css`, `packages/ui-kit/styles/components.css` | Fixed tokens and component styles |
| Edit | `client-ui/src/main.tsx`, `admin-ui/src/main.tsx` | CSS import order |
| Edit | `client-ui/src/styles/global.css` | Remove fonts, colliding `:root` vars, uppercase |
| Edit | `admin-ui/src/styles/global.css` | Remove fonts and colliding `:root` vars only (the admin restyle is the admin plan's job) |
| New | `packages/ui-kit/components/{Icon,Button,TextField,MoneyField,SelectField,TextArea,StatusPill,StickyFooter,BottomSheet,TabBar,Sidebar,PublicHeader}.tsx` | Base components |
| Move | `client-ui/src/components/shared/SearchableSelect.tsx` → `packages/ui-kit/components/SearchableSelect.tsx` | `SelectField` wraps it; leave a re-export shim |
| New | `packages/ui-kit/hooks/useMediaQuery.ts` | Breakpoint hook (`(min-width: 768px)`) |
| Rewrite | `client-ui/src/app/layout/AppShell.tsx`, `navigation.ts` | New shell |
| Delete | `client-ui/src/app/layout/Topbar.tsx`, `MobileNavDrawer.tsx`, `client-ui/src/app/layout/Sidebar.tsx` | Replaced by ui-kit `Sidebar`/`TabBar` |
| Edit | `client-ui/src/components/shared/PublicNav.tsx` | Becomes a thin wrapper around `PublicHeader` |
| New | `client-ui/public/moflow-logo.svg`, `admin-ui/public/moflow-logo.svg` | When design supplies it |
| Edit | `.github/workflows/ci-cd.yml` | Run `test-tenant-config.mjs` |

## 4. Steps

### 4.1 Contrast helper (`packages/tenant-config/contrast.ts`)

Keep it pure and import-free so the schema and the test script can both use it.

```ts
/** WCAG 2.x relative luminance of a #RRGGBB colour. */
export function relativeLuminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16)
  const channel = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

export const isHex = (v: string) => /^#[0-9A-Fa-f]{6}$/.test(v)
```

### 4.2 Schema changes (`packages/tenant-config/schema.ts`)

Every addition is **optional**, so `prdf.ts` and `kgolo.ts` validate without edits (the spec says to leave prdf.ts untouched).

1. `colorSchema`: add `ground: hexColor.optional()`.
2. `eligibilitySectionSchema`: add `question: z.string().min(1).optional()` and `help: z.string().min(1).optional()`.
3. `wizardSchema`: add
   ```ts
   chapters: z.array(z.object({
     id: z.enum(['business', 'money', 'documents']),
     label: z.string().min(1),
     steps: z.array(wizardStepId).min(1),
   })).optional(),
   ```
4. Add these refinements to `tenantConfigSchema` with `.superRefine((cfg, ctx) => { … })`, using zod 4's `ctx.addIssue({ code: 'custom', path, message })`:
   - **Chapters:** no step appears in two chapters, no chapter contains `'review'`, and every chapter step appears in `cfg.wizard.steps`.
   - **Contrast:** `contrastRatio(brand[800], '#FFFFFF') >= 4.5`. If `brandOn` is hex, `contrastRatio(brandOn, brand[800]) >= 4.5`. If `brandOn` isn't hex, add an issue: "brandOn must be a hex colour for the contrast guard". Messages must name the tenant id and both colours.
5. `TenantConfig` stays `z.infer<typeof tenantConfigSchema>`. Check that `npm run build` still passes in both apps; nothing reads the new fields yet except the theme.

### 4.3 The moflow tenant (`packages/tenant-config/tenants/moflow.ts`)

Copy the structure of `prdf.ts`, with a header comment that says this is the Grove tenant from the redesign spec, so values trace to spec §4.1, not to the live app.

| Field | Value |
|---|---|
| `id` | `'moflow'` |
| `displayName` | `'moFlow'` |
| `tagline` | `'Funding that moves with your business'` (placeholder, marked `TODO(copy)`) |
| `locale` / `currency` | `'en-ZA'` / `'ZAR'` |
| `logoPath` | `'/moflow-logo.svg'` |
| `domains` | moflow production hostnames when known. Until then, `[]` plus a `TODO(ops)` comment. An empty list is valid; the tenant is still reachable through `VITE_TENANT_ID`. |
| `color` | spec §4.1 verbatim, plus `ground: '#F5F1EA'` |
| `radius`, `type`, `density` | spec §4.1 verbatim |
| `motion` | `{ wizardTransition: 'slide', durationMs: { fast: 120, base: 220 }, easing: 'cubic-bezier(.2,.8,.2,1)', respectReducedMotion: true }` |
| `copy` | `{}` |
| `features` | all four `true` (`nonFinancialSupport: true`, per admin spec §12.6) |
| `wizard` | spec §7.2 verbatim, including `chapters` |
| `eligibility` | each section: `label` (sentence case: "Ownership", "Registration and compliance", "Developmental impact"), `question` and `help` from spec Screen 2, and `items` copied from prdf in sentence case with a `// TODO(Q5)` comment |

Register it in `packages/tenant-config/index.ts`: `export const TENANTS = [prdf, kgolo, moflow]`.

### 4.4 Tenant config test (`packages/tenant-config/test-tenant-config.mjs`)

Bundle `index.ts`, `schema.ts` and `contrast.ts` with esbuild, the same way as `test-resolution.mjs`. Cases:

1. For each tenant in `TENANTS`: `tenantConfigSchema.safeParse(t).success === true`. On failure, print the issues.
2. moflow: `contrastRatio(brand[800], '#FFFFFF') >= 4.5` (expect about 9.4) and `brandOn` vs brand-800 ≥ 4.5.
3. A synthetic tenant with `brand[800] = '#9BC4A6'` **fails** parsing with a contrast issue.
4. A synthetic tenant whose chapters contain `'review'` fails, and so does one where a step appears in two chapters.
5. Every `color.status.*.icon` in every tenant is a key of `ICON_NAMES` (exported from `packages/ui-kit/components/Icon.tsx` as a plain object, so the test can import it without React; put the map in `packages/ui-kit/components/iconNames.ts`).
6. `resolveTenantById('moflow')` returns moflow, and `assertNoDomainCollisions()` doesn't throw.

Add the CI step after `test-resolution.mjs`: `node packages/tenant-config/test-tenant-config.mjs`.

### 4.5 Theme writer (`packages/ui-kit/theme/applyTenantTheme.ts`)

It writes **one** `<style id="tenant-theme">` element (spec §4.3 requires a style tag so the media query works). It's appended to `<head>` after Vite's CSS, so it wins over `:root` values of equal specificity.

```ts
import type { TenantConfig } from '../../tenant-config/schema'

type Vars = Record<string, string>
const px = (n: number) => `${n}px`
const decl = (v: Vars) => Object.entries(v).map(([k, val]) => `${k}:${val};`).join('')

export function applyTenantTheme(t: TenantConfig, doc: Document = document): void {
  const { brand, status } = t.color
  const heading = t.type.headingFamily === 'sans' ? t.type.sans : t.type.headingFamily

  const base: Vars = {
    // Brand scale + on-brand text
    ...Object.fromEntries(Object.entries(brand).map(([step, hex]) => [`--brand-${step}`, hex])),
    '--brand-on': t.color.brandOn,
    '--surface': t.color.surface,
    '--ground': t.color.ground ?? '#F5F1EA',
    // Status tokens
    ...Object.fromEntries(
      (['verified', 'pending', 'rejected', 'missing'] as const).flatMap((s) => [
        [`--status-${s}-fg`, status[s].fg],
        [`--status-${s}-bg`, status[s].bg],
      ]),
    ),
    // Type (family/weights/line-height are breakpoint-independent)
    '--font-sans': t.type.sans,
    '--font-heading': heading,
    '--fw-regular': String(t.type.weights.regular),
    '--fw-medium': String(t.type.weights.medium),
    '--lh-tight': String(t.type.lineHeight.tight),
    '--lh-body': String(t.type.lineHeight.body),
    // Legacy names: keep every un-migrated rule in global.css working
    '--brand': brand[800],
    '--brand-accent': brand[600],
    '--brand-dark': brand[900],
    '--brand-soft': brand[50],
    '--brand-tint': brand[100],
    '--link': brand[800],
    '--border': 'var(--line)',
    '--border-light': 'var(--line)',
    '--bg': 'var(--ground)',
    '--bg-gradient': 'var(--ground)',
    '--text': 'var(--ink)',
    '--danger': status.rejected.fg, '--danger-soft': status.rejected.bg,
    '--ok': status.verified.fg,     '--ok-soft': status.verified.bg,
    '--alert': status.pending.fg,   '--alert-soft': status.pending.bg,
    '--font-body': 'var(--font-sans)',
    '--font-caption': 'var(--font-sans)',
    '--font-data': 'var(--font-sans)',
  }

  const perBreakpoint = (bp: 'mobile' | 'desktop'): Vars => {
    const r = t.radius[bp], s = t.type.scale[bp], d = t.density[bp]
    return {
      '--radius-control': px(r.control), '--radius-card': px(r.card), '--radius-pill': px(r.pill),
      '--radius': px(r.control), '--radius-lg': px(r.card), '--radius-sm': px(r.control), // legacy
      '--fs-caption': px(s.caption), '--fs-body': px(s.body), '--fs-subheading': px(s.subheading),
      '--fs-heading': px(s.heading), '--fs-title': px(s.title),
      '--gap-row': px(d.gapRow), '--pad-control': d.padControl, '--pad-card': d.padCard, '--pad-section': d.padSection,
    }
  }

  const css =
    `:root{${decl({ ...base, ...perBreakpoint('mobile') })}}` +
    `@media (min-width:768px){:root{${decl(perBreakpoint('desktop'))}}}`

  let el = doc.getElementById('tenant-theme') as HTMLStyleElement | null
  if (!el) {
    el = doc.createElement('style')
    el.id = 'tenant-theme'
    doc.head.appendChild(el)
  }
  el.textContent = css
}
```

Replace both apps' `src/lib/applyTenantTheme.ts` with:
```ts
export { applyTenantTheme } from '../../../packages/ui-kit/theme/applyTenantTheme'
```
`main.tsx` already calls it before render; leave that call as it is.

### 4.6 Fixed tokens and base styles (`packages/ui-kit/styles/base.css`)

```css
@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap');

:root {
  --ground: #F5F1EA;            /* overridden by tenant-theme when the tenant sets ground */
  --ink: #1B2A21;
  --muted: #5A6157;
  --line: #E3DCCF;
  --line-strong: #CFC6B5;
  --attention: #C2410C;
  --attention-text: #9A3412;
  --focus-ring: 0 0 0 3px rgba(31, 81, 53, .35);
  --tap-min: 44px;
  --tap-primary: 52px;
  --font-sans: 'Plus Jakarta Sans', system-ui, sans-serif;
}
@media (min-width: 768px) { :root { --tap-primary: 48px; } }

html { -webkit-text-size-adjust: 100%; }
body { background: var(--ground); color: var(--ink); font-family: var(--font-sans);
       font-size: var(--fs-body, 16px); line-height: var(--lh-body, 1.5); }
h1, h2, h3 { font-family: var(--font-heading, var(--font-sans)); font-weight: 800;
             line-height: var(--lh-tight, 1.2); text-transform: none; letter-spacing: 0; }
h1 { font-size: var(--fs-title); }
h2 { font-size: var(--fs-heading); }
h3 { font-size: var(--fs-subheading); }
:where(a, button, input, select, textarea, summary, [tabindex]):focus-visible {
  outline: none; box-shadow: var(--focus-ring); }
.ui-eyebrow { font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
.money, .ui-money { font-variant-numeric: tabular-nums; }
.ui-visually-hidden { position: absolute !important; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
}
```

### 4.7 Legacy stylesheet clean-up

`client-ui/src/styles/global.css`:
1. Delete line 1, the Google Fonts `@import` (Anton, Inter, Geist, IBM Plex Mono, Source Sans 3).
2. In the `:root` block (around lines 40–130), **delete** the declarations that collide with new tokens, so the tenant theme and `base.css` win: `--bg`, `--bg-gradient`, `--surface`, `--text`, `--muted`, `--border`, `--border-light`, every `--brand*`, `--link`, `--danger*`, `--ok*`, `--alert*`, `--font-heading`, `--font-body`, `--font-caption`, `--font-data`, `--radius*`.
3. Change `--sidebar-bg` to `var(--ground)`, `--sidebar-text` and `--sidebar-link` to `var(--ink)`, `--topbar-bg` to `var(--ground)`, and every `rgba(30, 64, 175, …)` literal (the old blue) to `var(--line)` (borders) or `var(--brand-100)` (tints). Grep for `30, 64, 175` and `#1e40af`; replace every hit.
4. Remove all 29 `text-transform: uppercase` rules **except** ones on small labels (≤ 13px), which become `class="ui-eyebrow"`-style rules. Add a comment wherever you keep one.

`admin-ui/src/styles/global.css`: apply only steps 1 and 2 (the font import and colliding `:root` vars). Everything else is the admin plan's phase 1.

`main.tsx` in both apps: use the import order from README §3.2.

### 4.8 Components (`packages/ui-kit/components/`)

All components: `forwardRef` where a DOM element is the root, `className` passthrough, no inline styles except computed widths, and CSS in `components.css` under the class named below.

**`iconNames.ts` and `Icon.tsx`.** Font Awesome 6.5.2 is already loaded from cdnjs in both `index.html` files, so `Icon` maps semantic names to FA classes:

```ts
export const ICON_NAMES = {
  check: 'fa-check', 'check-circle': 'fa-circle-check', clock: 'fa-clock', 'x-circle': 'fa-circle-xmark',
  upload: 'fa-upload', 'file-check': 'fa-file-circle-check', file: 'fa-file', 'file-alert': 'fa-file-circle-exclamation',
  bell: 'fa-bell', 'chevron-left': 'fa-chevron-left', 'chevron-right': 'fa-chevron-right', close: 'fa-xmark',
  home: 'fa-house', folder: 'fa-folder-open', wallet: 'fa-wallet', alert: 'fa-triangle-exclamation',
  info: 'fa-circle-info', eye: 'fa-eye', 'eye-off': 'fa-eye-slash', spinner: 'fa-spinner', chat: 'fa-comment-dots',
} as const
export type IconName = keyof typeof ICON_NAMES
```
`<Icon name="clock" label?="…" />` renders `<i class="fa-solid fa-clock ui-icon" aria-hidden="true">`, plus a visually hidden label when `label` is given.

**`Button`** (`.ui-button`)

| Prop | Type | Notes |
|---|---|---|
| `variant` | `'primary' \| 'secondary' \| 'text' \| 'danger-text'` | primary = filled brand-800 / brand-on; secondary = white with 1px `--line`; text = brand-800 link style; danger-text = `--status-rejected-fg` |
| `size` | `'md' \| 'lg'` | md 44px tall; lg `var(--tap-primary)` |
| `loading` | `boolean` | shows the spinner icon, sets `aria-busy`, keeps the width, disables clicks |
| `fullWidth` | `boolean` | |
| `as` | `'button' \| 'link'` | `link` renders a react-router `<Link>` with the same classes |
| `iconLeft` / `iconRight` | `IconName` | |

Hover and active use brand-900. Disabled uses `opacity: .45` and `cursor: not-allowed` and keeps the `disabled` attribute (not `aria-disabled`), so it's skipped by Tab. Exception: the review screen's "Submit application" uses `aria-disabled` plus a helper so screen-reader users can find out why. See phase 4.

**Field family.** All of these share a `FieldShell` (label above, control, helper, error) and reuse `fieldDomId` and `fieldErrorAttrs` from `FieldError.tsx`:

| Component | Class | Notes |
|---|---|---|
| `TextField` | `.ui-field` | 48px input, 16px font, props `label`, `helper`, `error`, `inputMode`, `autoComplete`, `type`, `required` |
| `TextArea` | `.ui-field` | `rows`; optional `counter={{ value, min, unit: 'words' }}` renders "15 / 50 words" in `--status-pending-fg` below `min` and `--status-verified-fg` at or above it; `aria-live="polite"` on the counter |
| `SelectField` | `.ui-field` | Wraps `SearchableSelect` when `searchable`, otherwise a native `<select>` |
| `MoneyField` | `.ui-field .ui-money-field` | See below |

**`MoneyField`.** The spec's acceptance criterion "Typing '250000' shows '250 000'" needs grouping **while typing**. `NumericInput` deliberately doesn't do that, because reformatting moves the caret. `MoneyField` keeps the caret stable:
- Keep only digits in state (`raw: string`). Display `formatGroups(raw)` with a regular space every 3 digits.
- On change: count the digits left of the caret in the new value (`digitsBefore`), strip non-digits, set `raw`, then in a `useLayoutEffect` put the caret after the same number of digits in the newly formatted string.
- Props: `label`, `value: number | null`, `onChange(number | null)`, `onBlur`, `size: 'md' | 'xl'` (xl = 56px, 22px bold, 2px brand-800 border for Screen 1), `helper`, `error`, `min`, `max`. **No clamping:** range errors are the caller's job (README §4, C11 in the spec reconciliation).
- A fixed "R" prefix, `inputMode="numeric"`, `autoComplete="off"`.
- Export `formatGroups` and `caretAfterDigits(formatted, n)` for unit tests (phase 3 adds the tests).

**`StatusPill`** (`.ui-status-pill`): `tone: 'verified' | 'pending' | 'rejected' | 'missing'`, `children` (the word). The icon comes from `activeTenant().color.status[tone].icon`. Colours come from `--status-{tone}-fg/bg`. Always icon + word (spec §5.6).

**`StickyFooter`** (`.ui-sticky-footer`): `position: sticky; bottom: 0`, ground background, 1px top border, `padding-bottom: calc(12px + env(safe-area-inset-bottom))`. At ≥ 768px it becomes a static action row (no stickiness). The slot holds the main button and an optional `note` line below it.

**`BottomSheet`** (`.ui-sheet`)

| Prop | Notes |
|---|---|
| `open`, `onClose` | Controlled |
| `title` | Rendered as `<h2>` and used for `aria-labelledby` |
| `children`, `footer` | |

- Below 768px: a sheet sliding up from the bottom, max-height 90dvh, with a drag handle.
- At 768px and up: a centred dialog, max-width 560px.
- Use the native `<dialog>` element with `showModal()`. That gives focus trapping, the inert background and Esc for free. Add a ✕ button (`aria-label="Close"`) and close on backdrop click.
- On close, return focus to the element that was focused when it opened (store `document.activeElement` on open).
- Swipe-down to close is optional. If you build it, ignore swipes that start inside a scrolled region.

**`TabBar`** (`.ui-tabbar`, phone only): `items: { to, label, icon: IconName }[]`. A fixed bottom bar, each item a `NavLink` at least 56px tall, with icon and label, and `aria-current="page"` (NavLink sets this) on the active item. Add `padding-bottom: env(safe-area-inset-bottom)`. Hide it when `useMediaQuery('(min-width: 768px)')` is true.

**`Sidebar`** (`.ui-sidebar`, ≥ 768px): `items` (same shape), `brand` (logo element) and `footer` (user block). Ground background; the active item is a white pill with brand-800 text in 700 weight. Width 240px on the client. The admin plan passes `variant="admin"` for its 232px `#ECE5D8` version.

**`PublicHeader`** (`.ui-public-header`): logo (links to `/`) on the left and `rightSlot` on the right (default: a "Sign in" text button to `/login`). Height 56px, no other navigation.

### 4.9 Client shell

`client-ui/src/app/layout/navigation.ts`:
```ts
export const clientNavItems = [
  { to: '/home', label: 'My funding', icon: 'home' },
  { to: '/documents', label: 'Documents', icon: 'folder' },
  { to: '/loans', label: 'Loans', icon: 'wallet' },
] as const
```
Delete `internalNavItems`. It's unused in client-ui (check with grep first).

`AppShell.tsx` (rewrite):
- Keep the props (`session`, `me`) and the `<Outlet context={{ session, me }} />` contract unchanged. Pages depend on it.
- Desktop: `<Sidebar items={clientNavItems} brand={<Logo/>} footer={<AccountBlock/>} />`. `AccountBlock` shows the name (from `me`), the email, and a "Sign out" text button (reuse the existing `supabase.auth.signOut()` and toast-on-error code).
- Phone: `<TabBar items={clientNavItems} />`. Hide it when `pathname.startsWith('/apply')` (spec §7.3).
- **Sign out on a phone is a spec gap**: the 3 tab items have no account entry. Until the hub header exists (phase 5), render a slim page header on phone with the logo, the bell, and an account icon button that opens a `BottomSheet` with the name, email and "Sign out". Phase 5 moves this into the hub header. List it in the PR as a decision for design to confirm.
- Notifications: keep the existing `useNotifications` call. The gate becomes `env.VITE_ENABLE_NOTIFICATIONS === 'true' && activeTenant().features.inAppNotifications`. Render a temporary bell button in that slim header and the desktop sidebar footer, reusing the existing list markup from the deleted `Topbar.tsx` (copy its notification list JSX into `client-ui/src/features/notifications/NotificationsList.tsx`). Phase 5 replaces it.
- Main content area: `<main id="main" className="ui-main">` with max-width 1120px, padding `var(--pad-section)`, and bottom padding of 72px on phone so the tab bar never covers content.
- Add a "Skip to content" link as the first focusable element.

`PublicNav.tsx` becomes `<PublicHeader logo={…} />`. Keep the export name so `LandingPage`, `EligibilityCheckPage` and `RegisterPage` don't change in this phase.

## 5. Edge cases

- **Tenant without `ground`** (prdf, kgolo): `--ground` falls back to `#F5F1EA`. **Check with the PO** whether PRDF should get sand. If not, add `ground: '#ffffff'` to prdf.ts, which means editing the file the spec says to leave alone. Default: accept sand. It's a known visual change for prdf, so flag it in the PR.
- **prdf and kgolo fonts:** with Inter no longer loaded, they render in system-ui (Q2 default). Don't add Inter back.
- **`headingFamily: 'sans'`:** must resolve to `type.sans`, otherwise headings would literally use the font "sans". Covered by a manual check.
- **A colour value that's a token, not hex** (kgolo uses `'inherit'` and `surface-1` in places): the theme writer copies the string through. Only brand-800 and `brandOn` are guarded.
- **Vite dev vs production CSS order:** dev injects `<style>` tags and production emits a `<link>`. The tenant style tag is appended later in `<head>` in both cases, so it wins. Check both with `npm run build && npm run preview`.

## 6. Tests

Automated: `node packages/tenant-config/test-tenant-config.mjs` (§4.4). All existing CI tests must still pass, especially `test-resolution.mjs`, `test-numeric-input.mjs` and `test-form-errors.mjs`.

Manual script, for each of moflow and prdf, at 360px, 768px and 1280px:
1. `/`: sand background (moflow), Plus Jakarta Sans everywhere, no Anton or uppercase headings, green primary buttons.
2. Sign in as `client.submitted@moflow.test`. Desktop: the sidebar has 3 items and "My funding" is the active pill. Phone: the tab bar has 3 items, the active item is announced as the current page (VoiceOver rotor), and no content hides behind the bar.
3. Open `/apply`: the tab bar is hidden on phone.
4. Tab through the shell: "Skip to content" comes first, and the focus ring is visible on every nav item.
5. Notifications: the bell opens the list, and marking an item read works (same behaviour as before).
6. Sign out works on both desktop and phone.
7. In the browser dev tools, set `prefers-reduced-motion: reduce` and open and close a `BottomSheet` (the account sheet on phone). There should be no slide animation, focus should return to the account button, and Esc should close it.
8. admin-ui under moflow: every page still works. Colours are green instead of blue; layout unchanged.

## 7. Acceptance

- [ ] QA 7 (colours, fonts, radius) passes between moflow and prdf with no code change.
- [ ] No Google Fonts request other than Plus Jakarta Sans in the network tab, in both apps.
- [ ] `grep -rn "Anton\|IBM Plex\|Geist\|Source Sans" client-ui/src admin-ui/src` returns nothing.
- [ ] `grep -n "30, 64, 175\|#1e40af" client-ui/src/styles/global.css` returns nothing.
- [ ] The contrast guard fails CI for a bad synthetic tenant (case 3).
- [ ] Spec §10: visible focus ring, targets ≥ 44px on every new component, and sheets that trap and return focus.
- [ ] README §3.4 definition of done.

## 8. Rollback

All of this is presentation. Reverting the PR restores the old look. The only data-adjacent change is the new tenant entry, which nothing in production resolves until moflow domains are added.

## 9. Out of scope for this phase

`ChoiceChips`, `YesNo`, `CheckboxCard` and `QuoteCard` (phase 3); `FlowHeader`, `DocumentRow` and `UploadSheet` (phase 4); `PhaseTimeline` and the final `NotificationsBell` (phase 5). No page content changes.
