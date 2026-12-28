import { Route } from 'react-router-dom'
import DeliveriesListPage from './pages/DeliveriesListPage'
import DeliveryFormPage from './pages/DeliveryFormPage'
import DeliveryDetailPage from './pages/DeliveryDetailPage'
import DeliveryArrivalPage from './pages/DeliveryArrivalPage'
import TicketFormPage from './pages/TicketFormPage'
import AnalysisFormPage from './pages/AnalysisFormPage'
import CooperativeValueFormPage from './pages/CooperativeValueFormPage'

export const deliveryRoutes = (
  <Route path="deliveries">
    <Route index element={<DeliveriesListPage />} />
    <Route path="new" element={<DeliveryFormPage />} />
    <Route path=":deliveryId" element={<DeliveryDetailPage />} />
    <Route path=":deliveryId/edit" element={<DeliveryFormPage />} />
    <Route path=":deliveryId/arrival" element={<DeliveryArrivalPage />} />
    <Route path=":deliveryId/ticket" element={<TicketFormPage />} />
    <Route path=":deliveryId/analysis" element={<AnalysisFormPage />} />
    <Route path=":deliveryId/value" element={<CooperativeValueFormPage />} />
  </Route>
)
