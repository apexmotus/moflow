import type { TenantConfig } from '../../tenant-config/schema'

/**
 * Writes the active tenant's tokens as CSS custom properties, for both apps.
 *
 * One `<style id="tenant-theme">` element rather than inline properties on
 * <html>: radius, type scale and density change at 768px, and only a
 * stylesheet can hold a media query (client portal redesign spec §4.3). It is
 * appended to <head> after Vite's CSS, so at equal specificity it wins over
 * the `:root` fallbacks in packages/ui-kit/styles/base.css and global.css.
 *
 * The legacy names (--brand, --danger, --radius, …) are written too, so every
 * rule in global.css not yet migrated to the new tokens keeps working.
 */

type Vars = Record<string, string>
const px = (n: number) => `${n}px`
const decl = (v: Vars) => Object.entries(v).map(([k, val]) => `${k}:${val};`).join('')

export function applyTenantTheme(t: TenantConfig, doc: Document = document): void {
  const { brand, status } = t.color
  // 'sans' means "same as the body face", not a font literally called sans.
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
    '--motion-fast': `${t.motion.durationMs.fast}ms`,
    '--motion-base': `${t.motion.durationMs.base}ms`,
    '--motion-easing': t.motion.easing,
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
    '--danger': status.rejected.fg,
    '--danger-soft': status.rejected.bg,
    '--ok': status.verified.fg,
    '--ok-soft': status.verified.bg,
    '--alert': status.pending.fg,
    '--alert-soft': status.pending.bg,
    '--font-body': 'var(--font-sans)',
    '--font-caption': 'var(--font-sans)',
    '--font-data': 'var(--font-sans)',
  }

  const perBreakpoint = (bp: 'mobile' | 'desktop'): Vars => {
    const r = t.radius[bp]
    const s = t.type.scale[bp]
    const d = t.density[bp]
    return {
      '--radius-control': px(r.control),
      '--radius-card': px(r.card),
      '--radius-pill': px(r.pill),
      // legacy
      '--radius': px(r.control),
      '--radius-lg': px(r.card),
      '--radius-sm': px(r.control),
      '--fs-caption': px(s.caption),
      '--fs-body': px(s.body),
      '--fs-subheading': px(s.subheading),
      '--fs-heading': px(s.heading),
      '--fs-title': px(s.title),
      '--gap-row': px(d.gapRow),
      '--pad-control': d.padControl,
      '--pad-card': d.padCard,
      '--pad-section': d.padSection,
      // Its two halves, so a full-bleed header can cancel the page padding.
      '--pad-section-y': d.padSection.trim().split(/\s+/)[0],
      '--pad-section-x': d.padSection.trim().split(/\s+/)[1] ?? d.padSection.trim().split(/\s+/)[0],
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
