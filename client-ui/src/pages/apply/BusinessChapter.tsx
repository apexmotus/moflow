import { activeTenant } from '../../../../packages/tenant-config'
import { GENDERS, INDUSTRIES, SPATIAL_TYPES } from '../../../../packages/domain/constraints'
import { Button } from '../../../../packages/ui-kit/components/Button'
import { CheckboxCard } from '../../../../packages/ui-kit/components/CheckboxCard'
import { FieldShell } from '../../../../packages/ui-kit/components/FieldShell'
import { NumericInput } from '../../../../packages/ui-kit/components/NumericInput'
import { SelectField } from '../../../../packages/ui-kit/components/SelectField'
import { TextField } from '../../../../packages/ui-kit/components/TextField'
import { AddressFields } from '../../components/shared/AddressFields'
import { useDraft } from '../../features/applications/ApplyLayout'
import { sliceOf } from '../../features/applications/chapters'
import { ApplyFrame, useApplyNav, useChapterErrors } from './ApplyFrame'

/** Screen 4 · Chapter 1: the business, where it is, and who owns it. */
export function BusinessChapter() {
  const draft = useDraft()
  const nav = useApplyNav()
  const { errors, validate } = useChapterErrors('business')
  const s1 = sliceOf(draft.state.data, 'step1')
  const s2 = sliceOf(draft.state.data, 'step2')
  const set = draft.setField
  const impact = activeTenant().features.impactFields

  async function next() {
    if (!validate()) return
    await draft.saveNow()
    nav.go('money')
  }

  return (
    <ApplyFrame
      route="business"
      heading="Tell us about your business"
      footer={
        <Button size="lg" fullWidth iconRight="chevron-right" onClick={() => void next()}>
          Continue to Money
        </Button>
      }
    >
      <div className="apply-form">
        <TextField
          field="businessName"
          label="Business name"
          helper="As registered with CIPC"
          autoComplete="organization"
          value={s1.businessName}
          error={errors.businessName}
          onChange={(e) => set('businessName', e.target.value)}
        />
        <TextField
          field="registrationNo"
          label="CIPC registration number"
          placeholder="2019/123456/07"
          value={s1.registrationNo}
          error={errors.registrationNo}
          onChange={(e) => set('registrationNo', e.target.value)}
        />
        <SelectField
          field="industry"
          label="Industry"
          searchable
          options={INDUSTRIES}
          value={s1.industry}
          error={errors.industry}
          placeholder="Choose your industry"
          onChange={(v) => set('industry', v as typeof s1.industry)}
        />
        <div className="apply-form__pair">
          <FieldShell field="yearsInOperation" label="Years in operation" error={errors.yearsInOperation}>
            <NumericInput
              field="yearsInOperation"
              mode="integer"
              min={0}
              className="ui-input"
              value={s2.yearsInOperation}
              error={errors.yearsInOperation}
              onChange={(v) => set('yearsInOperation', v as number)}
            />
          </FieldShell>
          <FieldShell field="monthsInOperation" label="Months" helper="On top of the years" error={errors.monthsInOperation}>
            <NumericInput
              field="monthsInOperation"
              mode="integer"
              min={0}
              max={11}
              className="ui-input"
              value={s2.monthsInOperation ?? null}
              error={errors.monthsInOperation}
              onChange={(v) => set('monthsInOperation', v)}
            />
          </FieldShell>
        </div>
        <FieldShell field="numberOfEmployees" label="Number of employees" error={errors.numberOfEmployees}>
          <NumericInput
            field="numberOfEmployees"
            mode="integer"
            min={1}
            className="ui-input"
            value={s2.numberOfEmployees}
            error={errors.numberOfEmployees}
            onChange={(v) => set('numberOfEmployees', v as number)}
          />
        </FieldShell>
        <AddressFields
          value={{
            addressLine1: s1.addressLine1,
            addressLine2: s1.addressLine2,
            city: s1.city,
            province: s1.province,
            country: s1.country,
          }}
          onChange={(addr) => {
            // Only the part that changed, so one keystroke is one write.
            for (const key of ['addressLine1', 'addressLine2', 'city', 'province', 'country'] as const) {
              if (addr[key] !== s1[key]) set(key, addr[key] as never)
            }
          }}
          errors={{ addressLine1: errors.addressLine1, city: errors.city, province: errors.province, country: errors.country }}
        />
        <SelectField
          field="spatialType"
          label="Where does the business operate?"
          options={SPATIAL_TYPES}
          value={s1.spatialType}
          error={errors.spatialType}
          onChange={(v) => set('spatialType', v as typeof s1.spatialType)}
        />

        <h2 className="apply-form__section">Ownership</h2>
        <SelectField
          field="gender"
          label="Primary director's gender"
          options={GENDERS}
          value={s1.gender}
          error={errors.gender}
          onChange={(v) => set('gender', v as typeof s1.gender)}
        />
        <FieldShell field="saCitizenshipPercentage" label="South African ownership (%)" error={errors.saCitizenshipPercentage}>
          <NumericInput
            field="saCitizenshipPercentage"
            mode="decimal"
            min={0}
            max={100}
            className="ui-input"
            value={s1.saCitizenshipPercentage}
            error={errors.saCitizenshipPercentage}
            onChange={(v) => set('saCitizenshipPercentage', v as number)}
          />
        </FieldShell>
        {impact ? (
          <fieldset className="apply-form__group">
            <legend className="ui-field__label">Tick everything that applies</legend>
            <CheckboxCard
              field="isBlackWomenOwned"
              title="More than 50.1% Black women owned"
              checked={s1.isBlackWomenOwned}
              onChange={(v) => set('isBlackWomenOwned', v)}
            />
            <CheckboxCard
              field="isHdp"
              title="Historically disadvantaged person (HDP)"
              checked={s1.isHdp}
              onChange={(v) => set('isHdp', v)}
            />
            <CheckboxCard
              field="isDisabled"
              title="Owned by a person with a disability"
              checked={s1.isDisabled}
              onChange={(v) => set('isDisabled', v)}
            />
          </fieldset>
        ) : null}
      </div>
    </ApplyFrame>
  )
}
