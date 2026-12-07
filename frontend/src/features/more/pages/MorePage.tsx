import { Link } from 'react-router-dom'

// Secondary destinations that do not fit in the bottom navigation.
const links = [
  { to: '/app/properties', label: 'Properties' },
  { to: '/app/campaigns', label: 'Campaigns' },
  { to: '/app/work/summary', label: 'Daily summary' },
]

export default function MorePage() {
  return (
    <section>
      <h1 className="text-2xl font-semibold text-stone-950">More</h1>
      <ul className="mt-4 space-y-2">
        {links.map((l) => (
          <li key={l.to}>
            <Link to={l.to} className="underline">{l.label}</Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
