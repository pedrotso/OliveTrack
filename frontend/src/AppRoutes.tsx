import { Link, Outlet, Route, Routes } from 'react-router-dom'
import AppLayout from './layouts/AppLayout'
import RequireSession, { type SessionStatus } from './routing/RequireSession'
import WorkspaceLayout from './layouts/WorkspaceLayout'
import { propertyRoutes } from './features/properties/routes'
import { campaignRoutes } from './features/campaigns/routes'
import { workerRoutes } from './features/workers/routes'
import { planningRoutes } from './features/planning/routes'
import { workRoutes } from './features/work/routes'
import { deliveryRoutes } from './features/deliveries/routes'
import TodayPage from './features/work/pages/TodayPage'
import MorePage from './features/more/pages/MorePage'
import UiCatalogPage from './dev/UiCatalogPage'

function HomePage() {
  return (
    <section className="max-w-2xl">
      <h1 className="text-3xl font-semibold tracking-tight text-stone-950 sm:text-4xl">
        Olive harvest management
      </h1>
      <p className="mt-3 text-lg leading-relaxed text-stone-700">
        Your workspace for campaigns, crews and harvest records.
      </p>
    </section>
  )
}

function NotFoundPage() {
  return (
    <section>
      <h1 className="text-3xl font-semibold tracking-tight text-stone-950">Page not found</h1>
      <p className="mt-3 text-stone-700">Check the address or return to the home page.</p>
      <Link to="/" className="mt-5 inline-flex rounded-lg bg-lime-900 px-4 py-2.5 font-semibold text-white hover:bg-lime-800">
        Back to home
      </Link>
    </section>
  )
}

export default function AppRoutes({ sessionStatus }: { sessionStatus: SessionStatus }) {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      {/* The signed-in workspace has its own mobile shell; access messages keep the public header. */}
      <Route path="app" element={sessionStatus === 'authenticated' ? <Outlet /> : <AppLayout />}>
        <Route element={<RequireSession sessionStatus={sessionStatus} />}>
          <Route element={<WorkspaceLayout />}>
            <Route index element={<TodayPage />} />
            {propertyRoutes}
            {campaignRoutes}
            {workerRoutes}
            {planningRoutes}
            {workRoutes}
            {deliveryRoutes}
            <Route path="more" element={<MorePage />} />
          </Route>
          {import.meta.env.DEV && <Route path="dev/ui" element={<UiCatalogPage />} />}
        </Route>
      </Route>
    </Routes>
  )
}
