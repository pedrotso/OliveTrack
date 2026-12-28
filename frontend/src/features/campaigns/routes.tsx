import { Route } from 'react-router-dom'
import CampaignsListPage from './pages/CampaignsListPage'
import CampaignFormPage from './pages/CampaignFormPage'
import CampaignDetailPage from './pages/CampaignDetailPage'
import CampaignStartPage from './pages/CampaignStartPage'
import CampaignClosePage from './pages/CampaignClosePage'

export const campaignRoutes = (
  <Route path="campaigns">
    <Route index element={<CampaignsListPage />} />
    <Route path="new" element={<CampaignFormPage />} />
    <Route path=":campaignId" element={<CampaignDetailPage />} />
    <Route path=":campaignId/edit" element={<CampaignFormPage />} />
    <Route path=":campaignId/start" element={<CampaignStartPage />} />
    <Route path=":campaignId/close" element={<CampaignClosePage />} />
  </Route>
)
