import { useState } from 'react'
import { BottomSheet } from '../../../components/ui/BottomSheet'
import { Button } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { NumberInput } from '../../../components/ui/NumberInput'
import { Segmented } from '../../../components/ui/Segmented'
import { Select } from '../../../components/ui/Select'
import { TextInput } from '../../../components/ui/TextInput'
import type { CollectionOrigin, DeliverySource } from '../../../mocks/types'
import { areaKey, originLabels, parseAreaKey, type AreaOption } from '../lib/deliveryData'

interface SourceSheetProps {
  /** null = closed; 'new' = add; a source = edit that source. */
  editing: DeliverySource | 'new' | null
  options: AreaOption[]
  onSave: (source: DeliverySource) => void
  onClose: () => void
}

const originOptions = (Object.keys(originLabels) as CollectionOrigin[]).map((value) => ({ value, label: originLabels[value] }))

function SourceFields({ initial, options, onSave, onClose }: { initial: DeliverySource | null } & Omit<SourceSheetProps, 'editing'>) {
  const [key, setKey] = useState(initial ? areaKey(initial.area) : '')
  const [knownKg, setKnownKg] = useState<number | null>(initial?.knownKg ?? null)
  const [origin, setOrigin] = useState<CollectionOrigin | null>(initial?.origin ?? null)
  const [variety, setVariety] = useState(initial?.variety ?? '')
  const [errors, setErrors] = useState<{ area?: string; kg?: string }>({})

  function chooseArea(value: string) {
    setKey(value)
    const parcelVariety = options.find((o) => o.key === value)?.variety
    if (parcelVariety && !variety) setVariety(parcelVariety)
  }

  function save() {
    const next: typeof errors = {}
    if (!key) next.area = 'Choose where the olives came from.'
    if (knownKg !== null && knownKg <= 0) next.kg = 'Enter kilos above 0, or leave it empty if not known.'
    setErrors(next)
    if (Object.keys(next).length) return
    onSave({ area: parseAreaKey(key), knownKg, origin, variety: variety.trim() || null })
  }

  return (
    <div className="flex flex-col gap-3.5">
      <Field label="Property or parcel" required error={errors.area}>
        <Select value={key} onChange={chooseArea} placeholder="Choose an area" options={options.map((o) => ({ value: o.key, label: o.label }))} />
      </Field>
      <Field label="Known weight" hint="Leave empty if this part of the load was not weighed. Unknown kilos stay unallocated." error={errors.kg}>
        <NumberInput value={knownKg} onChange={setKnownKg} unit="kg" />
      </Field>
      <Field label="Collection" group>
        <Segmented options={originOptions} value={origin} onChange={setOrigin} />
      </Field>
      <Field label="Variety">
        <TextInput value={variety} onChange={(e) => setVariety(e.target.value)} autoComplete="off" />
      </Field>
      <div className="flex flex-col gap-2.5">
        <Button block onClick={save}>
          {initial ? 'Save source' : 'Add source'}
        </Button>
        <Button variant="tertiary" block onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  )
}

/** Add or change one source of a trip: area, known kilos (optional), collection and variety (UC-15 steps 1–2, A2). */
export function SourceSheet({ editing, options, onSave, onClose }: SourceSheetProps) {
  const initial = editing === 'new' || editing === null ? null : editing
  return (
    <BottomSheet open={editing !== null} onClose={onClose} title={initial ? 'Change source' : 'Add source'}>
      {editing !== null && <SourceFields key={initial ? areaKey(initial.area) : 'new'} initial={initial} options={options} onSave={onSave} onClose={onClose} />}
    </BottomSheet>
  )
}
