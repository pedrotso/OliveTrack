import { Link, Outlet } from 'react-router-dom'
import PwaStatus from '../components/PwaStatus'

export default function AppLayout() {
  return (
    <div className="min-h-dvh bg-stone-50 text-stone-900">
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
          <Link to="/" className="rounded font-serif text-2xl font-bold tracking-tight text-lime-950">
            OliveTrack
          </Link>
          <PwaStatus />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-8 sm:py-12">
        <Outlet />
      </main>
    </div>
  )
}
