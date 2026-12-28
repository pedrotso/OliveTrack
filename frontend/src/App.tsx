import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import AppRoutes from './AppRoutes'
import { setRepository } from './data/repository'
import { SessionProvider } from './data/SessionProvider'
import { createLocalRepository, type LocalDatabase } from './offline'
import { createMockRepository, mockUsers, mockWorkspaces } from './mocks'
import DevToolbar from './mocks/DevToolbar'
import { ToastProvider } from './components/ui/Toast'

const queryClient = new QueryClient()

// P4.1 supplies the verified session and P4.2 the real data source. Until then,
// VITE_DEV_SESSION=authenticated opens /app in the dev server only, backed by synthetic mock data.
const devSession = import.meta.env.DEV && import.meta.env.VITE_DEV_SESSION === 'authenticated'
const devLocalStore = devSession && import.meta.env.VITE_DEV_LOCAL_STORE === 'true'

async function seedLocalStore(database: LocalDatabase, workspaceId: string) {
  const { seedSyntheticWorkspace } = await import('./offline/seed')
  await seedSyntheticWorkspace(database, mockUsers[0].id, workspaceId)
}

if (devSession) {
  setRepository(devLocalStore ? createLocalRepository({ userId: mockUsers[0].id, onOpen: seedLocalStore }) : createMockRepository())
}

export default function App() {
  const routes = (
    <BrowserRouter>
      <ToastProvider>
        <AppRoutes sessionStatus={devSession ? 'authenticated' : 'signed-out'} />
        {devSession && <DevToolbar />}
      </ToastProvider>
    </BrowserRouter>
  )
  return (
    <QueryClientProvider client={queryClient}>
      {devSession ? (
        <SessionProvider users={mockUsers} workspaces={mockWorkspaces}>
          {routes}
        </SessionProvider>
      ) : (
        routes
      )}
    </QueryClientProvider>
  )
}
