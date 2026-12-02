import { useEffect, useMemo } from 'react'
import { useCalculator } from '../../contexts/CalculatorContext'
import { indicativeQuote, type IndicativeQuote } from '../../lib/creditQuote'
import { useActiveLoanProduct, type LoanProduct } from '../../../../packages/client-core/useLoanProduct'
import { usePublicPricingConfig, type PublicPricingConfig } from '../../../../packages/client-core/usePricingConfig'
import { termOptions as termOptionsFor, validateAmount, type QuoteValidation } from './quoteRules'

export type UseQuote = {
  /** Product and pricing both loaded. */
  ready: boolean
  error: boolean
  retry: () => void
  product: LoanProduct | undefined
  pricing: PublicPricingConfig | undefined
  amount: number | null
  term: number
  setAmount: (v: number | null) => void
  setTerm: (m: number) => void
  termOptions: number[]
  validation: QuoteValidation
  /** Null while invalid or not ready. */
  estimate: IndicativeQuote | null
}

/** Where the amount and term live. The calculator context, unless given. */
export type QuoteStore = {
  amount: number
  term: number
  hasInteracted: boolean
  setCalculator: (amount: number, term: number) => void
}

/**
 * Screen 1's state: the stored quote, the product's limits and the estimate.
 * The maths is indicativeQuote(), unchanged. Typed amounts are never clamped.
 */
export function useQuote(store?: QuoteStore): UseQuote {
  // Phase 4's Change sheet passes a local store, so Cancel can discard edits.
  const context = useCalculator()
  const { amount: storedAmount, term: storedTerm, hasInteracted, setCalculator } = store ?? context
  const productQuery = useActiveLoanProduct()
  const pricingQuery = usePublicPricingConfig()
  const product = productQuery.data
  const pricing = pricingQuery.data

  // First visit: start at the product minimum, as LoanCalculator did.
  useEffect(() => {
    if (product && !hasInteracted) setCalculator(product.minAmount, storedTerm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id])

  // The context stores 0 for "nothing typed"; the field shows that as empty.
  const amount = storedAmount > 0 ? storedAmount : null
  const options = useMemo(() => (product ? termOptionsFor(product) : []), [product])
  const term = options.includes(storedTerm) ? storedTerm : (options[0] ?? storedTerm)

  const validation: QuoteValidation = product ? validateAmount(amount, product) : { ok: false, message: '' }

  const estimate = useMemo(
    () => (pricing && validation.ok && amount != null ? indicativeQuote(pricing, amount, term) : null),
    [pricing, validation.ok, amount, term],
  )

  return {
    ready: Boolean(product && pricing),
    error: productQuery.isError || pricingQuery.isError,
    retry: () => {
      void productQuery.refetch()
      void pricingQuery.refetch()
    },
    product,
    pricing,
    amount,
    term,
    setAmount: (v) => setCalculator(v ?? 0, term),
    setTerm: (m) => setCalculator(amount ?? 0, m),
    termOptions: options,
    validation,
    estimate,
  }
}
