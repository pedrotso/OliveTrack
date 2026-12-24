import { useId } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Checkbox } from '../../../components/ui/Checkbox'
import { formatHectares } from '../../../lib/format'
import type { ID, Parcel, Property } from '../../../mocks/types'
import type { CoverageSelection } from '../lib/coverageSelection'

interface CoveragePickerProps {
  properties: Property[]
  parcels: Parcel[]
  selection: CoverageSelection
  onChange: (selection: CoverageSelection) => void
  /** Error for the whole coverage (empty, dependents, conflicts). */
  error?: string | null
  /** Errors next to one property (whole property and parcels both ticked). */
  propertyErrors?: Record<ID, string>
  /** Coverage can't change (closed campaign); `lockedReason` says why. */
  locked?: boolean
  lockedReason?: string
}

function ErrorLine({ id, children }: { id?: string; children: string }) {
  return (
    <span id={id} role="alert" className="flex items-start gap-1.5 text-small font-bold text-err">
      <AlertTriangle aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
      {children}
    </span>
  )
}

function parcelMeta(p: Parcel): string {
  const parts = [p.variety ?? 'Variety not yet known', p.declaredAreaHa === null ? 'area not yet known' : formatHectares(p.declaredAreaHa)]
  if (p.archived) parts.push('archived')
  return parts.join(' · ')
}

/**
 * For each property: "Whole property" or a choice of its parcels. Both can be ticked, and the form
 * rejects that combination on save with an error next to the property, so the user sees the rule.
 */
export function CoveragePicker({ properties, parcels, selection, onChange, error, propertyErrors = {}, locked = false, lockedReason }: CoveragePickerProps) {
  const baseId = useId()
  const errorId = `${baseId}-error`

  function update(propertyId: ID, change: Partial<{ whole: boolean; parcels: ID[] }>) {
    const current = selection[propertyId] ?? { whole: false, parcels: [] }
    onChange({ ...selection, [propertyId]: { ...current, ...change } })
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-2.5" aria-describedby={error ? errorId : undefined}>
      <legend className="text-small font-bold">
        Coverage <span className="font-normal text-muted">(required)</span>
      </legend>
      <p className="-mt-1 text-small text-muted">
        {locked && lockedReason
          ? lockedReason
          : 'Choose the whole property, or only some of its parcels. Several properties are allowed.'}
      </p>
      {error && <ErrorLine id={errorId}>{error}</ErrorLine>}
      {properties.length === 0 && <p className="text-small text-muted">There are no properties you can use. Add one in Properties first.</p>}
      {properties.map((property) => {
        const s = selection[property.id] ?? { whole: false, parcels: [] }
        const own = parcels.filter((p) => p.propertyId === property.id && (!p.archived || s.parcels.includes(p.id)))
        const propertyError = propertyErrors[property.id]
        const groupError = `${baseId}-${property.id}-error`
        return (
          <div
            key={property.id}
            role="group"
            aria-labelledby={`${baseId}-${property.id}`}
            aria-describedby={propertyError ? groupError : undefined}
            className={`flex flex-col rounded-card border-2 bg-surface px-3.5 py-2.5 ${propertyError ? 'border-err' : 'border-line'}`}
          >
            <p id={`${baseId}-${property.id}`} className="font-bold break-words">
              {property.name}
              {property.archived && <span className="font-normal text-muted"> · archived</span>}
            </p>
            {property.municipality && <p className="text-caption text-muted">{property.municipality}</p>}
            <Checkbox
              checked={s.whole}
              disabled={locked}
              aria-invalid={propertyError ? true : undefined}
              onChange={(whole) => update(property.id, { whole })}
              label="Whole property"
            />
            {own.length > 0 ? (
              <div className="flex flex-col border-t border-line pt-1">
                <p className="pt-1 text-caption text-muted">Or only these parcels:</p>
                {own.map((parcel) => (
                  <Checkbox
                    key={parcel.id}
                    checked={s.parcels.includes(parcel.id)}
                    disabled={locked}
                    aria-invalid={propertyError ? true : undefined}
                    onChange={(checked) =>
                      update(property.id, {
                        parcels: checked ? [...s.parcels, parcel.id] : s.parcels.filter((id) => id !== parcel.id),
                      })
                    }
                    label={
                      <span className="flex flex-col">
                        <span>{parcel.name}</span>
                        <span className="text-caption font-normal text-muted">{parcelMeta(parcel)}</span>
                      </span>
                    }
                  />
                ))}
              </div>
            ) : (
              <p className="text-caption text-muted">No parcels: only the whole property can be covered.</p>
            )}
            {propertyError && <ErrorLine id={groupError}>{propertyError}</ErrorLine>}
          </div>
        )
      })}
    </fieldset>
  )
}
