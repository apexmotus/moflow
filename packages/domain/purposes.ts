/**
 * Wizard pick-lists the API doesn't constrain: what the funding is for, and the
 * banks offered. Both are free text on the server.
 *
 * Deliberately not in constraints.ts: that file is mirrored verbatim into
 * backend-node (scripts/generate-constraints.mjs, drift-checked in CI), and
 * nothing here is a rule the server enforces.
 */

/**
 * What the funding is for (the "category" half of `purpose`). Moved here from
 * client-ui's ApplyPage for the chapter redesign, in sentence case and with the
 * old "Exquipment" typo fixed. The API stores this as free text inside
 * `purpose`, so drafts and applications written with the old labels still hold
 * them: read them through normalisePurposeCategory.
 */
export const LOAN_PURPOSES = [
  'Purchase order',
  'Transport (trucking)',
  'Equipment purchase',
  'Infrastructure',
  'Working capital',
  'Inventory (stock)',
  'Short contracts of 3 years or less',
  'Renovations',
  'Expansion',
  'Marine transport',
  'Other',
] as const

/** Old labels whose wording changed, not just their case. */
const LOAN_PURPOSE_ALIASES: Record<string, (typeof LOAN_PURPOSES)[number]> = {
  'exquipment purchase': 'Equipment purchase',
  'short contracts not greater than 3 years': 'Short contracts of 3 years or less',
}

/**
 * The canonical label for a stored purpose category, matching case-insensitively
 * and through the renamed labels. Anything unrecognised comes back as it was
 * (trimmed), so a value is never lost on display.
 */
export function normalisePurposeCategory(raw: string | null | undefined): string {
  const value = (raw ?? '').trim()
  const key = value.toLowerCase()
  if (LOAN_PURPOSE_ALIASES[key]) return LOAN_PURPOSE_ALIASES[key]
  return LOAN_PURPOSES.find((p) => p.toLowerCase() === key) ?? value
}

/** Banks offered in the wizard. The API takes any name (`bankName` is free text). */
export const SA_BANKS = [
  'Absa',
  'African Bank',
  'Bidvest Bank',
  'Capitec Bank',
  'Discovery Bank',
  'FNB (First National Bank)',
  'Investec',
  'Nedbank',
  'Standard Bank',
  'TymeBank',
  'Bank Zero',
  'Other',
] as const

/**
 * A stored `purpose` ("<category>: <free text>") with its category prefix run
 * through normalisePurposeCategory, for screens that show the whole string.
 */
export function normalisePurposeText(purpose: string | null | undefined): string {
  const text = purpose ?? ''
  const at = text.indexOf(': ')
  if (at <= 0) return text
  return `${normalisePurposeCategory(text.slice(0, at))}: ${text.slice(at + 2)}`
}
