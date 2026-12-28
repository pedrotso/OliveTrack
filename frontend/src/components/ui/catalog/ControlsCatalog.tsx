import { useState, type ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import { Checkbox } from '../Checkbox'
import { DateInput } from '../DateInput'
import { Field } from '../Field'
import { NumberInput } from '../NumberInput'
import { SearchInput } from '../SearchInput'
import { Segmented, type SegmentedOption } from '../Segmented'
import { Select, type SelectOption } from '../Select'
import { TextArea } from '../TextArea'
import { TextInput } from '../TextInput'
import { TimeInput } from '../TimeInput'

type Attendance = 'present' | 'absent'
type Collection = 'tree' | 'ground' | 'mixed'

const attendanceOptions: SegmentedOption<Attendance>[] = [
  { value: 'present', label: 'Present', icon: Check },
  { value: 'absent', label: 'Absent', icon: X, tone: 'ink' },
]

const collectionOptions: SegmentedOption<Collection>[] = [
  { value: 'tree', label: 'Tree' },
  { value: 'ground', label: 'Ground' },
  { value: 'mixed', label: 'Mixed' },
]

const destinations: SelectOption[] = [
  { value: 'coop-olivar', label: 'Cooperativa del Olivar' },
  { value: 'lagar-serra', label: 'Lagar da Serra' },
  { value: 'coop-moura', label: 'Cooperativa Agrícola de Moura' },
]

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-4">
      <h3 className="font-display text-section font-semibold">{title}</h3>
      {children}
    </div>
  )
}

export default function ControlsCatalog() {
  const [vehicle, setVehicle] = useState('Tractor with trailer · 12-AB-34')
  const [weight, setWeight] = useState<number | null>(4215.5)
  const [emptyWeight, setEmptyWeight] = useState<number | null>(null)
  const [badWeight, setBadWeight] = useState<number | null>(null)
  const [yieldPct, setYieldPct] = useState<number | null>(18.4)
  const [value, setValue] = useState<number | null>(null)
  const [departure, setDeparture] = useState('07:15')
  const [arrival, setArrival] = useState('06:40')
  const [newTime, setNewTime] = useState('')
  const [workDate, setWorkDate] = useState('2026-12-14')
  const [emptyDate, setEmptyDate] = useState('')
  const [destination, setDestination] = useState('coop-olivar')
  const [pickDestination, setPickDestination] = useState('')
  const [unsetDestination, setUnsetDestination] = useState('')
  const [attendance, setAttendance] = useState<Attendance | null>('present')
  const [absentAttendance, setAbsentAttendance] = useState<Attendance | null>('absent')
  const [unmarked, setUnmarked] = useState<Attendance | null>(null)
  const [collection, setCollection] = useState<Collection | null>('ground')
  const [sameHours, setSameHours] = useState(true)
  const [includeBreaks, setIncludeBreaks] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [search, setSearch] = useState('')
  const [filledSearch, setFilledSearch] = useState('Maria')
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('Ticket weight typed with a wrong digit; corrected from the paper ticket.')

  const arrivalError = arrival && departure && arrival <= departure ? `Arrival must be after departure (${departure}).` : null

  return (
    <section aria-labelledby="controls-heading" className="flex flex-col gap-6">
      <h2 id="controls-heading" className="font-display text-title font-bold">
        Controls
      </h2>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="Text input">
          <Field label="Vehicle">
            <TextInput value={vehicle} onChange={(event) => setVehicle(event.target.value)} />
          </Field>
          <Field label="Driver" hint="Leave empty if the owner drives.">
            <TextInput placeholder="e.g. João Ribeiro" />
          </Field>
          <Field label="Licence plate" required error="Enter the licence plate, e.g. 12-AB-34.">
            <TextInput defaultValue="" />
          </Field>
          <Field label="Property">
            <TextInput value="North grove" disabled readOnly />
          </Field>
        </Card>

        <Card title="Number input">
          <Field label="Assigned weight" hint="As printed on the ticket (KILOS ASIGNADOS).">
            <NumberInput value={weight} onChange={setWeight} unit="kg" />
          </Field>
          <Field label="Total weight" hint="Unknown until the ticket arrives.">
            <NumberInput value={emptyWeight} onChange={setEmptyWeight} unit="kg" />
          </Field>
          <Field label="Accepted weight" required error="Enter the accepted weight in kg, e.g. 4 215,5.">
            <NumberInput value={badWeight} onChange={setBadWeight} unit="kg" />
          </Field>
          <Field label="Oil yield">
            <NumberInput value={yieldPct} onChange={setYieldPct} unit="%" decimals={2} />
          </Field>
          <Field label="Cooperative value">
            <NumberInput value={value} onChange={setValue} unit="€" decimals={2} placeholder="0,00" />
          </Field>
          <Field label="Declared area">
            <NumberInput value={12.75} onChange={() => {}} unit="ha" disabled />
          </Field>
          <p className="text-caption text-muted tabular">
            Values: {String(weight)} · {String(emptyWeight)} · {String(badWeight)} · {String(yieldPct)} · {String(value)}
          </p>
        </Card>

        <Card title="Time and date">
          <Field label="Departure time">
            <TimeInput value={departure} onChange={setDeparture} />
          </Field>
          <Field label="Arrival time" error={arrivalError}>
            <TimeInput value={arrival} onChange={setArrival} />
          </Field>
          <Field label="Break start" hint="24-hour time, e.g. 13:00.">
            <TimeInput value={newTime} onChange={setNewTime} />
          </Field>
          <Field label="Work date">
            <DateInput value={workDate} onChange={setWorkDate} />
          </Field>
          <Field label="Delivery date" required error="Choose the delivery date.">
            <DateInput value={emptyDate} onChange={setEmptyDate} />
          </Field>
          <Field label="Campaign start">
            <DateInput value="2026-10-15" onChange={() => {}} disabled />
          </Field>
        </Card>

        <Card title="Select">
          <Field label="Destination">
            <Select options={destinations} value={destination} onChange={setDestination} />
          </Field>
          <Field label="Destination" hint="Where the trailer unloads.">
            <Select options={destinations} value={pickDestination} onChange={setPickDestination} placeholder="Choose a destination" />
          </Field>
          <Field label="Destination" required error="Choose where the olives were delivered.">
            <Select options={destinations} value={unsetDestination} onChange={setUnsetDestination} placeholder="Choose a destination" />
          </Field>
          <Field label="Destination">
            <Select options={destinations} value="coop-moura" onChange={() => {}} disabled />
          </Field>
        </Card>

        <Card title="Segmented">
          <Field label="Attendance" group>
            <Segmented options={attendanceOptions} value={attendance} onChange={setAttendance} />
          </Field>
          <Field label="Attendance" group hint="Absent is filled in ink, not olive.">
            <Segmented options={attendanceOptions} value={absentAttendance} onChange={setAbsentAttendance} />
          </Field>
          <Field label="Collection" group>
            <Segmented options={collectionOptions} value={collection} onChange={setCollection} />
          </Field>
          <Field label="Maria Fernandes" group error="Mark Maria Fernandes as present or absent.">
            <Segmented options={attendanceOptions} value={unmarked} onChange={setUnmarked} />
          </Field>
          <Field label="Collection" group>
            <Segmented options={collectionOptions} value="tree" onChange={() => {}} disabled />
          </Field>
          <Segmented label="João Ribeiro attendance" options={attendanceOptions} value={null} onChange={() => {}} />
        </Card>

        <Card title="Checkbox">
          <Checkbox checked={sameHours} onChange={setSameHours} label="Same hours for everyone" />
          <Checkbox checked={includeBreaks} onChange={setIncludeBreaks} label="Include breaks in the summary" />
          <Field label="Confirmation" group error="Confirm the ticket matches the paper copy.">
            <Checkbox checked={confirmed} onChange={setConfirmed} label="The weights match the paper ticket" />
          </Field>
          <Checkbox checked onChange={() => {}} label="Campaign closed" disabled />
          <Checkbox checked={false} onChange={() => {}} label="Notify the cooperative" disabled />
        </Card>

        <Card title="Search">
          <SearchInput label="Search workers" value={search} onChange={setSearch} placeholder="Search workers" />
          <SearchInput label="Search workers" value={filledSearch} onChange={setFilledSearch} />
          <Field label="Worker" error="No worker called “Mara”. Check the spelling.">
            <SearchInput value="Mara" onChange={() => {}} />
          </Field>
          <SearchInput label="Search properties" value="" onChange={() => {}} placeholder="Search properties" disabled />
        </Card>

        <Card title="Text area">
          <Field label="Notes" hint="Optional. Visible to the whole team.">
            <TextArea value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Rain stopped work at 15:30" />
          </Field>
          <Field label="Reason for correction" required>
            <TextArea value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
          <Field label="Reason for cancelling" required error="Say why the delivery is cancelled.">
            <TextArea defaultValue="" rows={3} />
          </Field>
          <Field label="Closing note">
            <TextArea value="Campaign closed on 20/12/2026 after the last delivery." readOnly disabled rows={2} />
          </Field>
        </Card>
      </div>
    </section>
  )
}
