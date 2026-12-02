// Pure quote rules for Screen 1 (redesign spec). No React, no fetch, so
// scripts/test-quote.mjs can run them directly.

import type { EligibilityAnswers } from '../../contexts/CalculatorContext'

/** The term chips, before filtering to the product's limits. */
export const TERM_CHOICES = [6, 12, 24, 36, 48, 60] as const

/** Slider step (spec Screen 1). A presentation choice, not a business rule. */
export const AMOUNT_STEP = 10_000

export type QuoteValidation = { ok: true } | { ok: false; message: string }

type Limits = { minAmount: number; maxAmount: number; minTermMonths: number; maxTermMonths: number }

/** Regular space every 3 digits: 250000 → "250 000". */
export function groupDigits(n: number): string {
  return String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
}

export function termOptions(product: Pick<Limits, 'minTermMonths' | 'maxTermMonths'>): number[] {
  return TERM_CHOICES.filter((m) => m >= product.minTermMonths && m <= product.maxTermMonths)
}

/**
 * Range check for the typed amount. Never clamps: the applicant sees what they
 * typed and why it can't go through (plan README §4; spec QA 4).
 */
export function validateAmount(amount: number | null, product: Pick<Limits, 'minAmount' | 'maxAmount'>): QuoteValidation {
  if (amount == null || amount <= 0) return { ok: false, message: 'Enter an amount' }
  if (amount < product.minAmount) return { ok: false, message: `The minimum is R ${groupDigits(product.minAmount)}` }
  if (amount > product.maxAmount) return { ok: false, message: `The maximum is R ${groupDigits(product.maxAmount)}` }
  return { ok: true }
}

export const ELIGIBILITY_KEYS = ['ownership', 'compliance', 'impact'] as const

export function allAnswered(a: EligibilityAnswers): boolean {
  return ELIGIBILITY_KEYS.every((k) => typeof a[k] === 'boolean')
}

export function allYes(a: EligibilityAnswers): boolean {
  return ELIGIBILITY_KEYS.every((k) => a[k] === true)
}
