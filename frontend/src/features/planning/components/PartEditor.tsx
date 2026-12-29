import type { TaskType } from '../../../mocks/types'
import { Checkbox } from '../../../components/ui/Checkbox'
import { Field } from '../../../components/ui/Field'
import { Button } from '../../../components/ui/Button'
import { Select, type SelectOption } from '../../../components/ui/Select'
import { TimeInput } from '../../../components/ui/TimeInput'
import type { Errors, Part } from '../lib/draft'
import { taskOptions } from '../lib/planning'

interface PartEditorProps {
  part: Part
  onChange: (part: Part) => void
  /** Selected work areas; the area choice is shown only when there is more than one. */
  areaOptions: SelectOption[]
  /** Error keys are `${prefix}.area|start|end|break`. */
  prefix: string
  errors: Errors
  /** "for Maria Fernandes": added to labels so every field has a unique accessible name. */
  labelSuffix?: string
}

/** Area, task, start and end (with "Ends next day") and break of one planned assignment. All optional (A1). */
export function PartEditor({ part, onChange, areaOptions, prefix, errors, labelSuffix = '' }: PartEditorProps) {
  const set = (changes: Partial<Part>) => onChange({ ...part, ...changes })
  return (
    <div className="@container flex flex-col gap-3">
      {areaOptions.length > 1 && (
        <Field label={`Work area${labelSuffix}`} error={errors[`${prefix}.area`]}>
          <Select value={part.areaKey} onChange={(v) => set({ areaKey: v })} options={areaOptions} placeholder="Choose an area" />
        </Field>
      )}
      <Field label={`Task${labelSuffix}`}>
        <Select
          value={part.task}
          onChange={(v) => set({ task: v as TaskType | '' })}
          options={[{ value: '', label: 'Not decided yet' }, ...taskOptions]}
        />
      </Field>
      <div className="grid grid-cols-1 gap-3 @[18rem]:grid-cols-2">
        <Field label={`Start${labelSuffix}`} error={errors[`${prefix}.start`]}>
          <TimeInput value={part.start} onChange={(v) => set({ start: v })} />
        </Field>
        <Field label={`End${labelSuffix}`} error={errors[`${prefix}.end`]}>
          <TimeInput value={part.end} onChange={(v) => set({ end: v })} />
        </Field>
      </div>
      <Checkbox
        checked={part.nextDay}
        onChange={(nextDay) => set({ nextDay })}
        label={
          <>
            Ends next day<span className="sr-only">{labelSuffix}</span>
            <span className="block text-caption font-normal text-muted">The period still belongs to the day it starts.</span>
          </>
        }
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="text-small font-semibold">Breaks{labelSuffix}</legend>
        <p className="text-caption text-muted">Enter each break interval. Leave the list empty if no break is planned.</p>
        {part.breaks.map((plannedBreak, index) => (
          <div key={index} className="rounded-control border-2 border-line p-2">
            <div className="grid grid-cols-1 gap-2 @[18rem]:grid-cols-2">
              <Field label={`Break ${index + 1} start${labelSuffix}`} error={errors[`${prefix}.break.${index}`]}>
                <TimeInput
                  value={plannedBreak.start}
                  onChange={(start) => set({ breaks: part.breaks.map((item, i) => i === index ? { ...item, start } : item) })}
                />
              </Field>
              <Field label={`Break ${index + 1} end${labelSuffix}`}>
                <TimeInput
                  value={plannedBreak.end}
                  onChange={(end) => set({ breaks: part.breaks.map((item, i) => i === index ? { ...item, end } : item) })}
                />
              </Field>
            </div>
            <Checkbox
              checked={plannedBreak.countsAsWork}
              onChange={(countsAsWork) => set({ breaks: part.breaks.map((item, i) => i === index ? { ...item, countsAsWork } : item) })}
              label={`Break ${index + 1} counts as work${labelSuffix}`}
            />
            <Button
              variant="tertiary"
              size="sm"
              className="mt-1"
              onClick={() => set({ breaks: part.breaks.filter((_, i) => i !== index) })}
            >
              Remove break {index + 1}
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          className="self-start"
          onClick={() => set({ breaks: [...part.breaks, { start: '', end: '', countsAsWork: false }] })}
        >
          Add break
        </Button>
      </fieldset>
    </div>
  )
}
