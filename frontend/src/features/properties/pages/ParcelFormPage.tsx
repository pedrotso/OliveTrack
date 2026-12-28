import { useState, type FormEvent, type ReactNode } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, Trash2 } from 'lucide-react'
import FormScreen from '../../../components/shell/FormScreen'
import ActionDock from '../../../components/shell/ActionDock'
import { Button } from '../../../components/ui/Button'
import { Checkbox } from '../../../components/ui/Checkbox'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { LoadingState } from '../../../components/ui/LoadingState'
import { NumberInput } from '../../../components/ui/NumberInput'
import { Select, type SelectOption } from '../../../components/ui/Select'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { TextInput } from '../../../components/ui/TextInput'
import { useToast } from '../../../components/ui/toastContext'
import { useRemoveRecord, useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { newId } from '../../../lib/ids'
import type { Parcel, Property } from '../../../mocks/types'
import { ArchivedLabel, NeedsConnection, NoPermission, NotAvailable, SectionHeading } from '../components/PropertyBits'
import { inScope, joinReasons, newRecordMeta, parcelBlockers, sameName, useDependents, useStructure, type Dependents } from '../lib/propertyData'

const OTHER = '__other'

interface Errors {
  name?: string
  area?: string
  variety?: string
}

/** UC-05 step 7 and A2–A5 for a parcel: create, update, archive, reactivate or delete it. */
export default function ParcelFormPage() {
  const { propertyId = '', parcelId } = useParams()
  const location = useLocation()
  const { user } = useSession()
  const canManage = usePermission('properties.manage')
  const structure = useStructure()
  const dependents = useDependents()
  const editing = parcelId !== undefined
  const closeTo = `/app/properties/${propertyId}`
  const title = editing ? 'Edit parcel' : 'New parcel'

  const shell = (body: ReactNode) => (
    <FormScreen title={title} closeTo={closeTo}>
      {body}
    </FormScreen>
  )

  if (!canManage) return shell(<NoPermission backTo={closeTo} backLabel="Back to property" />)
  if (structure.isPending || dependents.isPending) return shell(<LoadingState label="Loading parcel…" rows={1} />)
  if (structure.isError || dependents.isError || !structure.properties || !structure.parcels || !dependents.data)
    return shell(
      <ErrorState
        title="Couldn't load the parcel"
        action={
          <Button
            onClick={() => {
              structure.refetch()
              dependents.refetch()
            }}
          >
            Try again
          </Button>
        }
      >
        Check the connection and try again.
      </ErrorState>,
    )

  const property = structure.properties.find((p) => p.id === propertyId)
  if (!property || !inScope(user, property.id)) return shell(<NotAvailable what="Property" backTo="/app/properties" backLabel="Back to properties" />)
  const existing = editing ? structure.parcels.find((p) => p.id === parcelId && p.propertyId === propertyId) : undefined
  if (editing && !existing) return shell(<NotAvailable what="Parcel" backTo={closeTo} backLabel="Back to property" />)

  const varieties = [...new Set(structure.parcels.map((p) => p.variety).filter((v): v is string => Boolean(v)))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  )

  return (
    <ParcelForm
      // A new key after "Save and add another" clears the form for the next parcel.
      key={existing?.id ?? location.key}
      property={property}
      existing={existing}
      siblings={structure.parcels.filter((p) => p.propertyId === propertyId && p.id !== parcelId)}
      varieties={varieties}
      dependents={dependents.data}
      closeTo={closeTo}
      title={title}
    />
  )
}

interface ParcelFormProps {
  property: Property
  existing?: Parcel
  siblings: Parcel[]
  varieties: string[]
  dependents: Dependents
  closeTo: string
  title: string
}

type Sheet = 'archive' | 'reactivate' | 'delete' | null

function ParcelForm({ property, existing, siblings, varieties, dependents, closeTo, title }: ParcelFormProps) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { workspace, online } = useSession()
  const save = useSaveRecord('parcels')
  const remove = useRemoveRecord('parcels')
  const [name, setName] = useState(existing?.name ?? '')
  const [area, setArea] = useState<number | null>(existing?.declaredAreaHa ?? null)
  const initialVariety = existing?.variety ?? null
  const [varietyChoice, setVarietyChoice] = useState(initialVariety === null ? '' : varieties.includes(initialVariety) ? initialVariety : OTHER)
  const [otherVariety, setOtherVariety] = useState(initialVariety !== null && !varieties.includes(initialVariety) ? initialVariety : '')
  const [addAnother, setAddAnother] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [failed, setFailed] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Sheet>(null)

  // A new parcel cannot be added to an archived property (BR-006).
  const blockedByArchive = !existing && property.archived
  const reasons = existing ? parcelBlockers(existing, dependents) : []
  const busy = save.isPending || remove.isPending

  const varietyOptions: SelectOption[] = [
    { value: '', label: 'Not known yet' },
    ...varieties.map((v) => ({ value: v, label: v })),
    { value: OTHER, label: 'Other…' },
  ]

  function validate(): Errors {
    const next: Errors = {}
    if (!name.trim()) next.name = 'Enter the parcel name.'
    else if (siblings.some((p) => sameName(p.name, name)))
      next.name = `${property.name} already has a parcel called "${name.trim()}". Use a different name.`
    if (area !== null && area <= 0) next.area = 'Enter an area greater than 0 ha, or leave it empty if not known.'
    if (varietyChoice === OTHER && !otherVariety.trim()) next.variety = 'Write the variety, or choose "Not known yet".'
    return next
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = validate()
    setErrors(next)
    setFailed(null)
    if (Object.keys(next).length) return
    const typedVariety = otherVariety.trim().replace(/\s+/g, ' ')
    // A typed variety that matches a known one is stored with the known spelling.
    const variety = varietyChoice === OTHER ? (varieties.find((v) => sameName(v, typedVariety)) ?? typedVariety) : varietyChoice || null
    const record: Parcel = {
      ...(existing ?? { ...newRecordMeta(newId(), workspace.id), propertyId: property.id, archived: false }),
      name: name.trim().replace(/\s+/g, ' '),
      declaredAreaHa: area,
      variety,
    }
    try {
      await save.mutateAsync(record)
      showToast('Parcel saved')
      if (addAnother) navigate(`/app/properties/${property.id}/parcels/new`, { replace: true })
      else navigate(closeTo, { replace: true })
    } catch {
      setFailed("Couldn't save the parcel. Check the connection and try again. What you typed is kept.")
    }
  }

  async function setArchived(archived: boolean) {
    setFailed(null)
    try {
      await save.mutateAsync({ ...existing!, archived })
      showToast(archived ? 'Parcel archived' : 'Parcel reactivated')
      setSheet(null)
      navigate(closeTo, { replace: true })
    } catch {
      setFailed(archived ? "Couldn't archive the parcel. Check the connection and try again." : "Couldn't reactivate the parcel. Check the connection and try again.")
      setSheet(null)
    }
  }

  async function deleteParcel() {
    setFailed(null)
    try {
      await remove.mutateAsync(existing!.id)
      showToast('Parcel deleted')
      navigate(closeTo, { replace: true })
    } catch {
      setFailed("Couldn't delete the parcel. Check the connection and try again.")
      setSheet(null)
    }
  }

  return (
    <FormScreen
      title={title}
      closeTo={closeTo}
      onSubmit={onSubmit}
      noValidate
      footer={
        <ActionDock split>
          <Button size="lg" variant="tertiary" onClick={() => navigate(closeTo)}>
            Cancel
          </Button>
          <Button size="lg" type="submit" loading={save.isPending && sheet === null} disabled={!online || blockedByArchive || busy}>
            {online ? 'Save parcel' : 'Save · needs a connection'}
          </Button>
        </ActionDock>
      }
    >
      <div className="flex flex-col gap-1">
        <p className="text-small text-muted">Property</p>
        <p className="font-bold break-words">{property.name}</p>
        {existing && (
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {existing.archived && <ArchivedLabel />}
            <SyncStamp state={existing.sync} />
          </div>
        )}
      </div>
      {!online && <NeedsConnection>Parcels are saved only online. What you typed stays here until you reconnect.</NeedsConnection>}
      {blockedByArchive && (
        <InlineAlert tone="warn" title="This property is archived">
          Reactivate the property before adding parcels to it.
        </InlineAlert>
      )}
      {failed && (
        <InlineAlert tone="err" role="alert">
          {failed}
        </InlineAlert>
      )}

      <Field label="Name" required error={errors.name}>
        <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={120} />
      </Field>
      <Field label="Declared area" hint="Leave empty if not known yet. You can add it later." error={errors.area}>
        <NumberInput value={area} onChange={setArea} unit="ha" />
      </Field>
      <Field label="Olive variety" error={varietyChoice === OTHER ? undefined : errors.variety}>
        <Select options={varietyOptions} value={varietyChoice} onChange={setVarietyChoice} />
      </Field>
      {varietyChoice === OTHER && (
        <Field label="Variety name" required error={errors.variety}>
          <TextInput value={otherVariety} onChange={(e) => setOtherVariety(e.target.value)} autoComplete="off" maxLength={60} />
        </Field>
      )}
      {!existing && !blockedByArchive && <Checkbox checked={addAnother} onChange={setAddAnother} label="Add another parcel after saving" />}

      {existing && (
        <>
          <SectionHeading>Manage parcel</SectionHeading>
          {existing.archived ? (
            <>
              <Button
                variant="secondary"
                icon={ArchiveRestore}
                block
                disabled={!online || busy || property.archived}
                onClick={() => setSheet('reactivate')}
              >
                Reactivate parcel
              </Button>
              {property.archived && <p className="-mt-1 text-small text-muted">Reactivate {property.name} first.</p>}
            </>
          ) : (
            <Button variant="secondary" icon={Archive} block disabled={!online || busy} onClick={() => setSheet('archive')}>
              Archive parcel
            </Button>
          )}
          {reasons.length === 0 ? (
            <Button variant="danger" icon={Trash2} block disabled={!online || busy} onClick={() => setSheet('delete')}>
              Delete parcel
            </Button>
          ) : (
            <p className="text-small text-muted">
              This parcel can't be deleted because it is used by {joinReasons(reasons)}.
              {existing.archived ? ' It stays archived with its history.' : ' Archive it instead: its history is kept.'}
            </p>
          )}
          {!online && <p className="-mt-1 text-small text-muted">Archiving, reactivating and deleting need a connection.</p>}
        </>
      )}

      {existing && (
        <>
          <ConfirmSheet
            open={sheet === 'archive'}
            title={`Archive ${existing.name}?`}
            consequence="It leaves the usual lists and can't be used for new campaigns, plans, work or deliveries. Its history is kept and you can reactivate it later. Unsaved changes on this screen are discarded."
            confirmLabel="Archive parcel"
            cancelLabel="Keep active"
            busy={save.isPending}
            onConfirm={() => void setArchived(true)}
            onCancel={() => setSheet(null)}
          />
          <ConfirmSheet
            open={sheet === 'reactivate'}
            title={`Reactivate ${existing.name}?`}
            consequence="It becomes available again for new campaigns, plans, work and deliveries. Unsaved changes on this screen are discarded."
            confirmLabel="Reactivate parcel"
            cancelLabel="Keep archived"
            busy={save.isPending}
            onConfirm={() => void setArchived(false)}
            onCancel={() => setSheet(null)}
          />
          <ConfirmSheet
            open={sheet === 'delete'}
            destructive
            title={`Delete ${existing.name}?`}
            consequence="The parcel is removed for everyone. This can't be undone."
            confirmLabel="Delete parcel"
            cancelLabel="Keep parcel"
            busy={remove.isPending}
            onConfirm={() => void deleteParcel()}
            onCancel={() => setSheet(null)}
          />
        </>
      )}
    </FormScreen>
  )
}
