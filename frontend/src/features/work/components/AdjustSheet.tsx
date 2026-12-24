import { useState } from 'react'
import { BottomSheet } from '../../../components/ui/BottomSheet'
import { Button } from '../../../components/ui/Button'
import { Checkbox } from '../../../components/ui/Checkbox'
import { Field } from '../../../components/ui/Field'
import { Select, type SelectOption } from '../../../components/ui/Select'
import { TimeInput } from '../../../components/ui/TimeInput'
import type { TaskType } from '../../../mocks/types'
import { timePairProblem, type Adjustment, type BreakDraft, type SecondAreaDraft, type WorkDraft } from '../lib/proposal'
import { isTask, taskOptions } from '../lib/workModel'

interface AdjustSheetProps {
  open: boolean
  name: string
  draft: WorkDraft
  current: Adjustment | undefined
  areaOptions: SelectOption[]
  onApply: (adjustment: Adjustment | null) => void
  onClose: () => void
}

type Errors = Partial<Record<'start' | 'end' | 'break' | 'secondArea' | 'secondStart' | 'secondEnd', string>>

/** Individual adjustment for one worker: own hours or task, an extra break, a second area (UC-10 A4–A7). */
export function AdjustSheet({ open, name, draft, current, areaOptions, onApply, onClose }: AdjustSheetProps) {
  const [start, setStart] = useState(current?.start ?? draft.start)
  const [end, setEnd] = useState(current?.end ?? draft.end)
  const [task, setTask] = useState<TaskType | ''>(current?.task ?? draft.task)
  const [extraBreak, setExtraBreak] = useState<BreakDraft | null>(current?.extraBreak ?? null)
  const [second, setSecond] = useState<SecondAreaDraft | null>(current?.second ?? null)
  const [errors, setErrors] = useState<Errors>({})

  function apply() {
    const next: Errors = {}
    const main = timePairProblem(start, end, 'work')
    if (main) next[start ? 'end' : 'start'] = main
    if (extraBreak && (!extraBreak.start || !extraBreak.end || extraBreak.start === extraBreak.end))
      next.break = 'Enter a break start and a later end, or untick the extra break.'
    if (second) {
      if (!second.areaKey) next.secondArea = 'Choose the second area.'
      const problem = timePairProblem(second.start, second.end, 'second-area')
      if (problem) next[second.start ? 'secondEnd' : 'secondStart'] = problem
      else if (!second.end) next.secondEnd = 'Enter when the work in the second area ended.'
    }
    setErrors(next)
    if (Object.keys(next).length > 0) return
    onApply({ start, end, task, extraBreak, second })
  }

  return (
    <BottomSheet open={open} onClose={onClose} title={`Adjust ${name}`} description="Only this worker changes. The group values stay as they are.">
      <div className="flex flex-col gap-3.5">
        <div className="grid grid-cols-1 gap-3 min-[300px]:grid-cols-2">
          <Field label="Start" error={errors.start}>
            <TimeInput value={start} onChange={setStart} />
          </Field>
          <Field label="End" error={errors.end} hint={end && start && end < start ? 'Next day' : undefined}>
            <TimeInput value={end} onChange={setEnd} />
          </Field>
        </div>
        <Field label="Task" hint="Leave empty only if not known yet: the work is saved as incomplete.">
          <Select options={taskOptions} value={task} placeholder="Choose a task" onChange={(v) => setTask(isTask(v) ? v : '')} />
        </Field>

        <Checkbox
          checked={extraBreak !== null}
          onChange={(on) => setExtraBreak(on ? { start: '', end: '' } : null)}
          label="Extra break for this worker"
        />
        {extraBreak && (
          <Field label="Extra break" group error={errors.break} hint="Taken off this worker's hours.">
            <div className="grid grid-cols-1 gap-3 min-[300px]:grid-cols-2">
              <TimeInput aria-label="Extra break start" value={extraBreak.start} onChange={(v) => setExtraBreak({ ...extraBreak, start: v })} />
              <TimeInput aria-label="Extra break end" value={extraBreak.end} onChange={(v) => setExtraBreak({ ...extraBreak, end: v })} />
            </div>
          </Field>
        )}

        <Checkbox
          checked={second !== null}
          onChange={(on) => setSecond(on ? { areaKey: '', task: task, start: end, end: '' } : null)}
          label="Also worked in a second area"
        />
        {second && (
          <div className="flex flex-col gap-3 rounded-card border border-line p-3">
            <Field label="Second area" error={errors.secondArea}>
              <Select options={areaOptions} value={second.areaKey} placeholder="Choose an area" onChange={(v) => setSecond({ ...second, areaKey: v })} />
            </Field>
            <Field label="Task in the second area">
              <Select options={taskOptions} value={second.task} placeholder="Choose a task" onChange={(v) => setSecond({ ...second, task: isTask(v) ? v : '' })} />
            </Field>
            <div className="grid grid-cols-1 gap-3 min-[300px]:grid-cols-2">
              <Field label="Start" error={errors.secondStart}>
                <TimeInput value={second.start} onChange={(v) => setSecond({ ...second, start: v })} />
              </Field>
              <Field label="End" error={errors.secondEnd}>
                <TimeInput value={second.end} onChange={(v) => setSecond({ ...second, end: v })} />
              </Field>
            </div>
          </div>
        )}

        <Button block onClick={apply}>
          Apply to {name.split(' ')[0]}
        </Button>
        {current && (
          <Button variant="secondary" block onClick={() => onApply(null)}>
            Use group values
          </Button>
        )}
        <Button variant="tertiary" block onClick={onClose}>
          Cancel
        </Button>
      </div>
    </BottomSheet>
  )
}
