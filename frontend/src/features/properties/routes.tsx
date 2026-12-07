import { Route } from 'react-router-dom'
import PropertiesListPage from './pages/PropertiesListPage'
import PropertyFormPage from './pages/PropertyFormPage'
import PropertyDetailPage from './pages/PropertyDetailPage'
import ParcelFormPage from './pages/ParcelFormPage'

export const propertyRoutes = (
  <Route path="properties">
    <Route index element={<PropertiesListPage />} />
    <Route path="new" element={<PropertyFormPage />} />
    <Route path=":propertyId" element={<PropertyDetailPage />} />
    <Route path=":propertyId/edit" element={<PropertyFormPage />} />
    <Route path=":propertyId/parcels/new" element={<ParcelFormPage />} />
    <Route path=":propertyId/parcels/:parcelId/edit" element={<ParcelFormPage />} />
  </Route>
)
