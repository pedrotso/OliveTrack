import { NavLink, Outlet } from 'react-router-dom'

// Skeleton of the mobile workspace shell: content area plus bottom navigation.
// Styling follows the approved design proposal (docs/design/plano-design-p5.md).
const tabs = [
  { to: '/app', label: 'Today', end: true },
  { to: '/app/plans', label: 'Plan' },
  { to: '/app/deliveries', label: 'Deliveries' },
  { to: '/app/workers', label: 'Workers' },
  { to: '/app/more', label: 'More' },
]

export default function WorkspaceLayout() {
  return (
    <div className="pb-20">
      <Outlet />
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white">
        <ul className="mx-auto flex max-w-lg justify-around">
          {tabs.map((t) => (
            <li key={t.to}>
              <NavLink
                to={t.to}
                end={t.end}
                className={({ isActive }) =>
                  `flex min-h-14 items-center px-2 text-sm ${isActive ? 'font-semibold text-lime-900' : 'text-stone-600'}`
                }
              >
                {t.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
