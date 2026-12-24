import { Route } from 'react-router-dom'
import WorkersListPage from './pages/WorkersListPage'
import WorkerFormPage from './pages/WorkerFormPage'
import WorkerDetailPage from './pages/WorkerDetailPage'

export const workerRoutes = (
  <Route path="workers">
    <Route index element={<WorkersListPage />} />
    <Route path="new" element={<WorkerFormPage />} />
    <Route path=":workerId" element={<WorkerDetailPage />} />
    <Route path=":workerId/edit" element={<WorkerFormPage />} />
  </Route>
)
