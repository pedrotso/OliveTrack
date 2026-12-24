import { useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { CloudOff, Smartphone } from 'lucide-react'
import FormScreen from '../../../components/shell/FormScreen'
import ActionDock from '../../../components/shell/ActionDock'
import { Button, ButtonLink } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { TextInput } from '../../../components/ui/TextInput'
import { Select } from '../../../components/ui/Select'
import { Checkbox } from '../../../components/ui/Checkbox'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { ErrorState } from '../../../components/ui/ErrorState'
import { LoadingState } from '../../../components/ui/LoadingState'
import { useToast } from '../../../components/ui/toastContext'
import { useList, useRecord, useSaveRecord } from '../../../data/hooks'
import { queryKeys } from '../../../data/queryKeys'
import { usePermission, useSession } from '../../../data/session'
import { newId } from '../../../lib/ids'
import type { IdDocumentType, Worker } from '../../../mocks/types'
import { DuplicatesSheet } from '../components/DuplicatesSheet'
import { findPossibleDuplicates, type PossibleDuplicate } from '../lib/duplicates'
import { countryName, countryOptions, documentTypeLabels } from '../lib/workerText'

const NO_DOCUMENT = 'none'

interface Values {
  fullName: string
  phone: string
  /** '' = not chosen yet, 'none' = no document recorded. */
  docType: string
  idNumber: string
  country: string
  isDriver: boolean
  canOperateMachinery: boolean
}

type Errors = Partial<Record<'fullName' | 'phone' | 'docType' | 'idNumber', string>>

const docTypeOptions = [
  ...(['DNI', 'NIE', 'NIF', 'passport', 'other'] as IdDocumentType[]).map((value) => ({ value, label: documentTypeLabels[value] })),
  { value: NO_DOCUMENT, label: 'No document recorded' },
]

const emptyValues: Values = { fullName: '', phone: '', docType: '', idNumber: '', country: '', isDriver: false, canOperateMachinery: false }

function valuesOf(worker: Worker): Values {
  return {
    fullName: worker.fullName,
    phone: worker.phone ?? '',
    docType: worker.idDocumentType ?? (worker.idNumber ? '' : NO_DOCUMENT),
    idNumber: worker.idNumber ?? '',
    country: worker.country ?? '',
    isDriver: worker.isDriver,
    canOperateMachinery: worker.canOperateMachinery,
  }
}

function validate(v: Values): Errors {
  const errors: Errors = {}
  if (!v.fullName.trim()) errors.fullName = "Enter the worker's full name."
  if (v.phone.trim() && !/^\+?[\d\s().-]{6,}$/.test(v.phone.trim())) errors.phone = 'Use digits only, with an optional + and spaces, e.g. +34 600 000 001.'
  const hasNumber = v.idNumber.trim() !== ''
  if (hasNumber && (v.docType === '' || v.docType === NO_DOCUMENT)) errors.docType = 'Choose the type of document for this number.'
  if (!hasNumber && v.docType !== '' && v.docType !== NO_DOCUMENT) errors.idNumber = 'Enter the document number, or choose “No document recorded”.'
  return errors
}

/** Values the user typed, cleaned only at the edges; the document number keeps its letters and leading zeros. */
function fieldsOf(v: Values) {
  const docType = v.docType === '' || v.docType === NO_DOCUMENT ? null : (v.docType as IdDocumentType)
  return {
    fullName: v.fullName.trim().replace(/\s+/g, ' '),
    phone: v.phone.trim() || null,
    idDocumentType: docType,
    idNumber: docType ? v.idNumber.trim() : null,
    country: v.country || null,
    isDriver: v.isDriver,
    canOperateMachinery: v.canOperateMachinery,
  }
}

/** Add worker (UC-07 steps 2–5, A7) and Edit worker (UC-07 A4). */
export default function WorkerFormPage() {
  const { workerId } = useParams()
  const canManage = usePermission('workers.manage')
  const record = useRecord('workers', workerId)
  const isEdit = workerId !== undefined
  const title = isEdit ? 'Edit worker' : 'Add worker'
  const closeTo = isEdit ? `/app/workers/${workerId}` : '/app/workers'

  if (!canManage) {
    return (
      <FormScreen title={title} closeTo={closeTo}>
        <ErrorState title={isEdit ? "You can't edit workers" : "You can't add workers"} action={<ButtonLink to={closeTo} variant="secondary">Go back</ButtonLink>}>
          This needs the “Manage workers” permission. Ask the owner if you need it.
        </ErrorState>
      </FormScreen>
    )
  }
  if (!isEdit) return <WorkerForm key="new" initial={emptyValues} />
  if (record.isPending) {
    return (
      <FormScreen title={title} closeTo={closeTo}>
        <LoadingState label="Loading worker…" rows={2} />
      </FormScreen>
    )
  }
  if (record.isError || !record.data) {
    return (
      <FormScreen title={title} closeTo="/app/workers">
        <ErrorState
          title={record.isError ? "Couldn't load this worker" : 'Worker not found'}
          action={<ButtonLink to="/app/workers" variant="secondary">Back to workers</ButtonLink>}
        >
          {record.isError ? 'Check your connection and try again.' : 'It may have been deleted, or it is not stored on this phone.'}
        </ErrorState>
      </FormScreen>
    )
  }
  return <WorkerForm key={record.data.id} worker={record.data} initial={valuesOf(record.data)} />
}

function WorkerForm({ worker, initial }: { worker?: Worker; initial: Values }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showToast } = useToast()
  const { online, workspace } = useSession()
  const workers = useList('workers')
  const save = useSaveRecord('workers')
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState<Errors>({})
  const [duplicates, setDuplicates] = useState<PossibleDuplicate[] | null>(null)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const isEdit = worker !== undefined
  const closeTo = isEdit ? `/app/workers/${worker.id}` : '/app/workers'
  // Existing profiles change only online (UC-07 A4, BR-013). A worker created on this phone and not sent
  // yet is still the pending creation, so it can be corrected offline.
  const locked = isEdit && !online && worker.sync !== 'local'
  const dirty = JSON.stringify(values) !== JSON.stringify(initial)

  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((v) => ({ ...v, [key]: value }))
    if (key in errors) setErrors((e) => ({ ...e, [key]: undefined }))
  }

  async function persist() {
    setSaveError(null)
    const fields = fieldsOf(values)
    const record: Worker = worker
      ? { ...worker, ...fields }
      : { id: newId(), workspaceId: workspace.id, revision: 0, sync: 'local', updatedAt: new Date().toISOString(), active: true, ...fields }
    try {
      const stored = await save.mutateAsync(record)
      queryClient.setQueryData(queryKeys.record(workspace.id, 'workers', stored.id), stored)
      const onPhone = stored.sync === 'local'
      if (isEdit) showToast(onPhone ? 'Changes saved on this phone' : 'Changes saved', onPhone ? { icon: Smartphone } : undefined)
      else showToast(onPhone ? 'Worker saved on this phone' : 'Worker saved', onPhone ? { icon: Smartphone } : undefined)
      navigate(`/app/workers/${stored.id}`, { replace: true })
    } catch {
      setDuplicates(null)
      setSaveError("Couldn't save the worker. Your entries are still here: try again.")
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked) return
    const found = validate(values)
    setErrors(found)
    if (Object.values(found).some(Boolean)) {
      const first = (['fullName', 'phone', 'docType', 'idNumber'] as const).find((k) => found[k])
      document.getElementById(`worker-${first}`)?.focus()
      return
    }
    const matches = findPossibleDuplicates(fieldsOf(values), workers.data ?? [], worker?.id)
    // On edit, only warn when the identifying values changed.
    const identityChanged = !isEdit || values.fullName !== initial.fullName || values.idNumber !== initial.idNumber || values.phone !== initial.phone
    if (matches.length > 0 && identityChanged) setDuplicates(matches)
    else void persist()
  }

  const close = () => (dirty && !locked ? setConfirmDiscard(true) : navigate(closeTo))

  return (
    <FormScreen
      title={isEdit ? 'Edit worker' : 'Add worker'}
      closeTo={closeTo}
      onClose={close}
      onSubmit={handleSubmit}
      noValidate
      footer={
        <ActionDock split>
          <Button variant="tertiary" size="lg" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" size="lg" loading={save.isPending && duplicates === null} disabled={locked}>
            {isEdit ? 'Save changes' : 'Save worker'}
          </Button>
        </ActionDock>
      }
    >
      {locked ? (
        <InlineAlert tone="warn" icon={CloudOff} title="Editing needs a connection">
          Changes to an existing worker are checked by the server, so they can't be made offline. You can still add new workers. Connect
          to edit {worker.fullName}.
        </InlineAlert>
      ) : isEdit ? (
        worker.sync === 'local' && (
          <InlineAlert tone="info" icon={Smartphone}>
            This worker is only on this phone. Your changes will be sent together with the new profile.
          </InlineAlert>
        )
      ) : (
        <InlineAlert tone="info">
          Adding a worker doesn't create an account for them or verify their documents.{!online && ' You can add workers offline: they are saved on this phone and sent later.'}
        </InlineAlert>
      )}
      {saveError && (
        <InlineAlert tone="err" role="alert">
          {saveError}
        </InlineAlert>
      )}

      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-3.5">
        <legend className="sr-only">Worker details</legend>
        <Field label="Full name" required error={errors.fullName} id="worker-fullName">
          <TextInput value={values.fullName} onChange={(e) => set('fullName', e.target.value)} autoComplete="off" autoCapitalize="words" />
        </Field>
        <Field label="Phone" error={errors.phone} id="worker-phone" hint="Used to call them from the profile.">
          <TextInput type="tel" inputMode="tel" autoComplete="off" value={values.phone} onChange={(e) => set('phone', e.target.value)} />
        </Field>

        <p className="mt-1 font-display text-section font-bold">Identification</p>
        <Field label="Document type" error={errors.docType} id="worker-docType">
          <Select options={docTypeOptions} value={values.docType} onChange={(v) => set('docType', v)} placeholder="Choose a document type" disabled={locked} />
        </Field>
        <Field
          label="Document number"
          error={errors.idNumber}
          id="worker-idNumber"
          hint="Type it exactly as on the document, with letters and leading zeros. It isn't verified."
        >
          <TextInput
            value={values.idNumber}
            onChange={(e) => set('idNumber', e.target.value)}
            disabled={values.docType === NO_DOCUMENT}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </Field>
        <Field label="Issuing country" id="worker-country">
          <Select
            options={
              values.country && !countryOptions.some((o) => o.value === values.country)
                ? [...countryOptions, { value: values.country, label: countryName(values.country) ?? values.country }]
                : countryOptions
            }
            value={values.country}
            onChange={(v) => set('country', v)}
            placeholder="Choose a country"
            disabled={locked}
          />
        </Field>

        <p className="mt-1 font-display text-section font-bold">Capabilities</p>
        <div className="flex flex-col">
          <Checkbox checked={values.isDriver} onChange={(v) => set('isDriver', v)} label="Can drive" disabled={locked} />
          <Checkbox checked={values.canOperateMachinery} onChange={(v) => set('canOperateMachinery', v)} label="Operates machinery" disabled={locked} />
          <p className="text-small text-muted">Capabilities help when planning. They don't certify the worker or record work done.</p>
        </div>
      </fieldset>

      <DuplicatesSheet
        open={duplicates !== null}
        matches={duplicates ?? []}
        proceedLabel={isEdit ? 'Save anyway' : 'Create anyway'}
        busy={save.isPending}
        onProceed={() => void persist()}
        onClose={() => setDuplicates(null)}
      />
      <ConfirmSheet
        open={confirmDiscard}
        title={isEdit ? 'Discard your changes?' : 'Discard this worker?'}
        consequence={isEdit ? 'The profile keeps its saved values.' : 'What you typed is not saved anywhere.'}
        confirmLabel={isEdit ? 'Discard changes' : 'Discard worker'}
        cancelLabel="Keep editing"
        destructive
        onConfirm={() => navigate(closeTo)}
        onCancel={() => setConfirmDiscard(false)}
      />
    </FormScreen>
  )
}
