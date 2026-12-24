import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import FormScreen from '../../../components/shell/FormScreen'
import ActionDock from '../../../components/shell/ActionDock'
import { Button } from '../../../components/ui/Button'
import { Checkbox } from '../../../components/ui/Checkbox'
import { ErrorState } from '../../../components/ui/ErrorState'
import { Field } from '../../../components/ui/Field'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { LoadingState } from '../../../components/ui/LoadingState'
import { NumberInput } from '../../../components/ui/NumberInput'
import { TextArea } from '../../../components/ui/TextArea'
import { TextInput } from '../../../components/ui/TextInput'
import { useToast } from '../../../components/ui/toastContext'
import { useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import { newId } from '../../../lib/ids'
import type { Property } from '../../../mocks/types'
import { NeedsConnection, NoPermission, NotAvailable } from '../components/PropertyBits'
import { inScope, newRecordMeta, sameName, useStructure } from '../lib/propertyData'

interface Errors {
  name?: string
  municipality?: string
  area?: string
}

/** UC-05 steps 3–10 for a property: create (with optional parcels next, A1) or update it. */
export default function PropertyFormPage() {
  const { propertyId } = useParams()
  const { user } = useSession()
  const canManage = usePermission('properties.manage')
  const { properties, isPending, isError, refetch } = useStructure()
  const editing = propertyId !== undefined
  const closeTo = editing ? `/app/properties/${propertyId}` : '/app/properties'
  const title = editing ? 'Edit property' : 'New property'

  const shell = (body: ReactNode) => (
    <FormScreen title={title} closeTo={closeTo}>
      {body}
    </FormScreen>
  )

  if (!canManage) return shell(<NoPermission backTo={closeTo} backLabel={editing ? 'Back to property' : 'Back to properties'} />)
  if (isPending) return shell(<LoadingState label="Loading property…" rows={1} />)
  if (isError || !properties)
    return shell(
      <ErrorState title="Couldn't load properties" action={<Button onClick={refetch}>Try again</Button>}>
        Check the connection and try again.
      </ErrorState>,
    )

  const existing = editing ? properties.find((p) => p.id === propertyId) : undefined
  if (editing && (!existing || !inScope(user, existing.id)))
    return shell(<NotAvailable what="Property" backTo="/app/properties" backLabel="Back to properties" />)

  return <PropertyForm key={existing?.id ?? 'new'} existing={existing} others={properties.filter((p) => p.id !== propertyId)} closeTo={closeTo} title={title} />
}

function PropertyForm({ existing, others, closeTo, title }: { existing?: Property; others: Property[]; closeTo: string; title: string }) {
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { workspace, online } = useSession()
  const save = useSaveRecord('properties')
  const [name, setName] = useState(existing?.name ?? '')
  const [municipality, setMunicipality] = useState(existing?.municipality ?? '')
  const [area, setArea] = useState<number | null>(existing?.declaredAreaHa ?? null)
  const [notes, setNotes] = useState(existing?.notes ?? '')
  const [addParcels, setAddParcels] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [failed, setFailed] = useState(false)

  function validate(): Errors {
    const next: Errors = {}
    if (!name.trim()) next.name = 'Enter the property name.'
    else if (others.some((p) => sameName(p.name, name)))
      next.name = `Another property is already called "${name.trim()}". Use a different name.`
    if (!municipality.trim()) next.municipality = 'Enter the municipality or a short location.'
    if (area !== null && area <= 0) next.area = 'Enter an area greater than 0 ha, or leave it empty if not known.'
    return next
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const next = validate()
    setErrors(next)
    setFailed(false)
    if (Object.keys(next).length) return
    const record: Property = {
      ...(existing ?? { ...newRecordMeta(newId(), workspace.id), archived: false }),
      name: name.trim().replace(/\s+/g, ' '),
      municipality: municipality.trim(),
      declaredAreaHa: area,
      notes: notes.trim() || null,
    }
    try {
      const saved = await save.mutateAsync(record)
      showToast('Property saved')
      navigate(addParcels ? `/app/properties/${saved.id}/parcels/new` : `/app/properties/${saved.id}`, { replace: true })
    } catch {
      setFailed(true)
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
          <Button size="lg" type="submit" loading={save.isPending} disabled={!online}>
            {online ? 'Save property' : 'Save · needs a connection'}
          </Button>
        </ActionDock>
      }
    >
      {!online && <NeedsConnection>Properties are saved only online. What you typed stays here until you reconnect.</NeedsConnection>}
      {failed && (
        <InlineAlert tone="err" role="alert" title="Couldn't save the property">
          Check the connection and try again. What you typed is kept.
        </InlineAlert>
      )}
      <Field label="Name" required error={errors.name}>
        <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" maxLength={120} />
      </Field>
      <Field label="Municipality or location" required hint="For example: Úbeda (Jaén)." error={errors.municipality}>
        <TextInput value={municipality} onChange={(e) => setMunicipality(e.target.value)} autoComplete="off" maxLength={120} />
      </Field>
      <Field label="Declared area" hint="Leave empty if not known yet. You can add it later." error={errors.area}>
        <NumberInput value={area} onChange={setArea} unit="ha" />
      </Field>
      <Field label="Notes">
        <TextArea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={1000} />
      </Field>
      {!existing && (
        <Checkbox checked={addParcels} onChange={setAddParcels} label="Add parcels after saving" />
      )}
      {!existing && <p className="-mt-2 text-small text-muted">Parcels are optional. Without them, work is recorded for the whole property.</p>}
    </FormScreen>
  )
}
