import { Route } from 'react-router-dom'
import SchedulePage from './pages/SchedulePage'
import PlanFormPage from './pages/PlanFormPage'

export const planningRoutes = (
  <Route path="plans">
    <Route index element={<SchedulePage />} />
    <Route path="new" element={<PlanFormPage />} />
    <Route path=":planId/edit" element={<PlanFormPage />} />
  </Route>
)
