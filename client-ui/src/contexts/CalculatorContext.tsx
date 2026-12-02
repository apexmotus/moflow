import { createContext, useCallback, useContext, useState } from 'react'

// No longer clamps against LOAN_AMOUNT_MIN/MAX — this context just stores
// amount/term for cross-page persistence. Clamping against the real product
// limits happens in LoanCalculator.tsx, where the product data is actually
// fetched (see useActiveLoanProduct() in packages/client-core/useLoanProduct.ts).

/** Answers to the three yes/no questions on /check (redesign spec Screen 2). */
export type EligibilityAnswers = { ownership?: boolean; compliance?: boolean; impact?: boolean }

type CalculatorState = {
  amount: number
  term: number
  /** False once the user has actually touched the calculator (vs. still showing the initial placeholder). */
  hasInteracted: boolean
  setCalculator: (amount: number, term: number) => void
  eligibility: EligibilityAnswers
  setEligibility: (next: EligibilityAnswers) => void
  /** Forget the quote and the answers, once the draft holds them. */
  clearQuote: () => void
}

const SESSION_KEY = 'prdf_calc'
const ELIGIBILITY_KEY = 'prdf_eligibility'
const DEFAULT_AMOUNT = 0
const DEFAULT_TERM = 6

function readSession(): { amount: number; term: number } | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (typeof parsed.amount === 'number' && typeof parsed.term === 'number') {
      return { amount: parsed.amount, term: parsed.term }
    }
    return null
  } catch {
    return null
  }
}

function readEligibility(): EligibilityAnswers {
  try {
    const raw = sessionStorage.getItem(ELIGIBILITY_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw)
    const out: EligibilityAnswers = {}
    for (const key of ['ownership', 'compliance', 'impact'] as const) {
      if (typeof parsed?.[key] === 'boolean') out[key] = parsed[key]
    }
    return out
  } catch {
    return {}
  }
}

const CalculatorContext = createContext<CalculatorState>({
  amount: DEFAULT_AMOUNT,
  term: DEFAULT_TERM,
  hasInteracted: false,
  setCalculator: () => {},
  eligibility: {},
  setEligibility: () => {},
  clearQuote: () => {}
})

export function CalculatorProvider({ children }: { children: React.ReactNode }) {
  const saved = readSession()
  const [amount, setAmount] = useState(saved?.amount ?? DEFAULT_AMOUNT)
  const [term, setTerm] = useState(saved?.term ?? DEFAULT_TERM)
  const [hasInteracted, setHasInteracted] = useState(Boolean(saved))
  const [eligibility, setEligibilityState] = useState<EligibilityAnswers>(readEligibility)

  const setCalculator = useCallback((newAmount: number, newTerm: number) => {
    setAmount(newAmount)
    setTerm(newTerm)
    setHasInteracted(true)
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ amount: newAmount, term: newTerm }))
    } catch {
      // sessionStorage unavailable — silently ignore
    }
  }, [])

  const setEligibility = useCallback((next: EligibilityAnswers) => {
    setEligibilityState(next)
    try {
      sessionStorage.setItem(ELIGIBILITY_KEY, JSON.stringify(next))
    } catch {
      // sessionStorage unavailable — silently ignore
    }
  }, [])

  const clearQuote = useCallback(() => {
    setAmount(DEFAULT_AMOUNT)
    setTerm(DEFAULT_TERM)
    setHasInteracted(false)
    setEligibilityState({})
    try {
      sessionStorage.removeItem(SESSION_KEY)
      sessionStorage.removeItem(ELIGIBILITY_KEY)
    } catch {
      // sessionStorage unavailable — silently ignore
    }
  }, [])

  return (
    <CalculatorContext value={{ amount, term, hasInteracted, setCalculator, eligibility, setEligibility, clearQuote }}>
      {children}
    </CalculatorContext>
  )
}

export function useCalculator(): CalculatorState {
  return useContext(CalculatorContext)
}
