import { CalendarRange, ClipboardList, MapPin, UserCheck, type LucideIcon } from 'lucide-react'
import ScreenTitle from '../../../components/shell/ScreenTitle'
import { Card } from '../../../components/ui/Card'
import { ListRow } from '../../../components/ui/ListRow'
import { Avatar } from '../../../components/ui/Avatar'
import { useSession } from '../../../data/session'

interface Destination {
  to: string
  title: string
  meta: string
  icon: LucideIcon
}

// Destinations that do not fit in the bottom navigation (USA-01). Documents and indicators (P5.3)
// join this list when they exist.
const groups: { heading: string; items: Destination[] }[] = [
  {
    heading: 'Farm',
    items: [
      { to: '/app/properties', title: 'Properties', meta: 'Properties and parcels', icon: MapPin },
      { to: '/app/campaigns', title: 'Campaigns', meta: 'Coverage, start and close', icon: CalendarRange },
    ],
  },
  {
    heading: 'Work records',
    items: [
      { to: '/app/work/attendance', title: 'Attendance', meta: 'Present and absent by day', icon: UserCheck },
      { to: '/app/work/summary', title: 'Daily summary', meta: 'Hours, tasks and gaps by day', icon: ClipboardList },
    ],
  },
]

export default function MorePage() {
  const { user, workspace } = useSession()
  return (
    <>
      <ScreenTitle title="More" />
      <Card className="flex items-center gap-3">
        <Avatar name={user.name} />
        <div className="min-w-0">
          <p className="font-bold break-words">{user.name}</p>
          <p className="text-caption text-muted">
            {user.role === 'owner' ? 'Owner' : 'Manager'} of {workspace.name}
          </p>
        </div>
      </Card>
      {groups.map((group) => (
        <section key={group.heading} aria-labelledby={`more-${group.heading}`} className="flex flex-col gap-2">
          <h2 id={`more-${group.heading}`} className="mt-2 font-display text-section font-semibold">
            {group.heading}
          </h2>
          <Card flush>
            <ul className="divide-y divide-line">
              {group.items.map(({ to, title, meta, icon: Icon }) => (
                <li key={to}>
                  <ListRow
                    to={to}
                    title={title}
                    meta={meta}
                    leading={<Icon aria-hidden="true" className="size-6 shrink-0 text-olival-600" />}
                  />
                </li>
              ))}
            </ul>
          </Card>
        </section>
      ))}
    </>
  )
}
