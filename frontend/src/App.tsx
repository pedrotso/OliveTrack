import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import AppRoutes from './AppRoutes'

const queryClient = new QueryClient()

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        {/* P4.1 supplies the verified session state here. */}
        <AppRoutes sessionStatus="signed-out" />
      </BrowserRouter>
    </QueryClientProvider>
  )
}
