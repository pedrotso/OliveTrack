import { Link, useLocation } from 'react-router-dom'
import { CalendarDays, LayoutGrid, Sun, Truck, Users, type LucideIcon } from 'lucide-react'
import { can, useSession } from '../../data/session'
import type { Permission } from '../../mocks/types'

interface Tab {
  to: string
  label: string
  icon: LucideIcon
  /** Other route prefixes that belong to this tab, so detail screens keep their tab highlighted. */
  alsoActive?: string[]
  /**
   * The tab is hidden only when the user has none of these (USA-01). Omitted = always shown.
   * Today:      home screen; always shown.
   * Plan:       plans.edit, work.record (recording work starts from the plan).
   * Deliveries: deliveries.record, deliveries.correct, weighing.record, financial.view.
   * Workers:    workers.manage, plans.edit, work.record, work.correct (all act on workers).
   * More:       properties, campaigns and the daily summary; always shown.
   * The owner holds every permission, so the owner always sees all five.
   */
  anyOf?: Permission[]
}

const tabs: Tab[] = [
  { to: '/app', label: 'Today', icon: Sun, alsoActive: ['/app/work/attendance', '/app/work/actual', '/app/work/corrections'] },
  { to: '/app/plans', label: 'Plan', icon: CalendarDays, anyOf: ['plans.edit', 'work.record'] },
  {
    to: '/app/deliveries',
    label: 'Deliveries',
    icon: Truck,
    anyOf: ['deliveries.record', 'deliveries.correct', 'weighing.record', 'financial.view'],
  },
  { to: '/app/workers', label: 'Workers', icon: Users, anyOf: ['workers.manage', 'plans.edit', 'work.record', 'work.correct'] },
  { to: '/app/more', label: 'More', icon: LayoutGrid, alsoActive: ['/app/properties', '/app/campaigns', '/app/work/summary'] },
]

const within = (pathname: string, prefix: string) => pathname === prefix || pathname.startsWith(`${prefix}/`)

function isActive(tab: Tab, pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/'
  // Today is the /app index: exact match only, otherwise every screen would light it up.
  const own = tab.to === '/app' ? path === '/app' : within(path, tab.to)
  return own || (tab.alsoActive ?? []).some((prefix) => within(path, prefix))
}

/**
 * Main navigation in the thumb zone. The active tab has olive text, a heavier icon and a gold bar on
 * top, so it never relies on colour alone. `fixed={false}` renders it in the flow and `currentPath`
 * overrides the address used for the active tab (both for the component catalogue).
 */
export default function BottomNav({ fixed = true, currentPath }: { fixed?: boolean; currentPath?: string }) {
  const { user } = useSession()
  const location = useLocation()
  const pathname = currentPath ?? location.pathname
  const visible = tabs.filter((tab) => !tab.anyOf || tab.anyOf.some((p) => can(user, p)))

  return (
    <nav
      aria-label="Main"
      className={`border-t border-line bg-surface pb-[calc(6px+env(safe-area-inset-bottom))] ${
        fixed ? 'fixed inset-x-0 bottom-0 z-30' : ''
      }`}
    >
      <ul
        className="mx-auto grid max-w-lg pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]"
        style={{ gridTemplateColumns: `repeat(${visible.length}, minmax(0, 1fr))` }}
      >
        {visible.map((tab) => {
          const active = isActive(tab, pathname)
          const Icon = tab.icon
          return (
            <li key={tab.to}>
              <Link
                to={tab.to}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[58px] flex-col items-center justify-center gap-0.5 px-0.5 text-center text-[12px] leading-[14px] font-bold break-words ${
                  active
                    ? 'text-olival-700 before:absolute before:inset-x-[22%] before:top-0 before:h-1 before:rounded-b before:bg-azeite-500'
                    : 'text-muted hover:text-ink'
                }`}
              >
                <Icon aria-hidden="true" className="size-6" strokeWidth={active ? 2.5 : 2} />
                {tab.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
