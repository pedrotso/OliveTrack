import { Route } from 'react-router-dom'
import AttendancePage from './pages/AttendancePage'
import ActualWorkPage from './pages/ActualWorkPage'
import DailySummaryPage from './pages/DailySummaryPage'
import WorkCorrectionPage from './pages/WorkCorrectionPage'

// TodayPage is the /app index route; see AppRoutes.
export const workRoutes = (
  <Route path="work">
    <Route path="attendance" element={<AttendancePage />} />
    <Route path="actual" element={<ActualWorkPage />} />
    <Route path="summary" element={<DailySummaryPage />} />
    <Route path="corrections/:recordId" element={<WorkCorrectionPage />} />
  </Route>
)
