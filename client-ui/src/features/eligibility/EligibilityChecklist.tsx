import { useState } from 'react'
import type { TenantConfig } from '../../../../packages/tenant-config'
import type { EligibilityAnswers } from '../../contexts/CalculatorContext'
import { ELIGIBILITY_KEYS } from '../quote/quoteRules'

type Eligibility = TenantConfig['eligibility']

type EligibilityChecklistProps = {
  criteria: Eligibility
  /** Stored answers: a section answered Yes starts fully ticked. */
  value: EligibilityAnswers
  /** Called with one answer per section: true once every item in it is ticked. */
  onChange: (answers: EligibilityAnswers) => void
}

/**
 * The full checklist, for tenants whose eligibility sections have no
 * `question` (prdf and kgolo today; plan README §5, Q1). Moved out of the old
 * EligibilityCheckPage. "Every item ticked" counts as Yes for that section.
 */
export function EligibilityChecklist({ criteria, value, onChange }: EligibilityChecklistProps) {
  // Seeded from the stored answers, so the ticks match what the footer button
  // is going on after a reload.
  const [checked, setChecked] = useState<Set<string>>(
    () => new Set(ELIGIBILITY_KEYS.flatMap((k) => (value[k] ? criteria[k].items : []))),
  )

  function toggle(item: string) {
    const next = new Set(checked)
    if (next.has(item)) next.delete(item)
    else next.add(item)
    setChecked(next)
    const answers: EligibilityAnswers = {}
    for (const key of ELIGIBILITY_KEYS) answers[key] = criteria[key].items.every((i) => next.has(i))
    onChange(answers)
  }

  return (
    <div className="check-checklist">
      {ELIGIBILITY_KEYS.map((key) => {
        const section = criteria[key]
        return (
          <fieldset key={key} className="ui-question-card">
            <legend>
              <span className="ui-eyebrow">{section.label}</span>
            </legend>
            {section.items.map((item) => (
              <label key={item} className="check-checklist__item">
                <input type="checkbox" checked={checked.has(item)} onChange={() => toggle(item)} />
                <span>{item}</span>
              </label>
            ))}
          </fieldset>
        )
      })}
    </div>
  )
}
