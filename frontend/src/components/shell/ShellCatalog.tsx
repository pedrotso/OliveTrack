import type { ReactNode } from 'react'
import { Pencil, Plus } from 'lucide-react'
import { Button, IconButton } from '../ui/Button'
import ActionDock from './ActionDock'
import AppBar from './AppBar'
import BottomNav from './BottomNav'
import OfflineBar from './OfflineBar'
import PageHeader from './PageHeader'
import ScreenTitle from './ScreenTitle'
import { CurrentCampaignProvider } from './CurrentCampaign'
import { DockPlacementContext } from './shellContext'
import { SyncSummaryView } from './SyncSummary'

function Demo({ label, children }: { label: string; children: ReactNode }) {
  return (
    <figure className="flex flex-col gap-2">
      <figcaption className="text-small font-bold text-muted">{label}</figcaption>
      <div className="w-full max-w-[360px] overflow-hidden rounded-card border border-line bg-pedra">{children}</div>
    </figure>
  )
}

// Static previews of the workspace shell. The real shell is WorkspaceLayout; here the parts render in
// the page flow (no fixed positioning) so they can be compared with docs/design/mockups-p5.html.
export default function ShellCatalog() {
  return (
    <section aria-labelledby="catalog-shell" className="flex flex-col gap-6">
      <h2 id="catalog-shell" className="font-display text-section font-bold">
        Shell
      </h2>

      <Demo label="App bar (live data: current campaign and sync summary)">
        <CurrentCampaignProvider>
          <AppBar />
        </CurrentCampaignProvider>
      </Demo>

      <Demo label="Sync summary states">
        <div className="flex flex-wrap gap-2 p-3">
          <SyncSummaryView pending={3} review={0} online />
          <SyncSummaryView pending={0} review={2} online />
          <SyncSummaryView pending={0} review={0} online />
          <SyncSummaryView pending={0} review={0} online={false} />
        </div>
      </Demo>

      <Demo label="Offline bar">
        <OfflineBar show />
      </Demo>

      <Demo label="Page header (detail screens) and screen title">
        <PageHeader title="Campaign" backTo="/app/dev/ui" actions={<IconButton icon={Pencil} label="Edit campaign" />} />
        <div className="flex flex-col gap-4 p-3.5">
          <ScreenTitle level={2} title="Harvest 2026 · North grove" />
          <ScreenTitle context="Monday 14/12/2026" title="Today" level={2} />
        </div>
      </Demo>

      <DockPlacementContext.Provider value="inline">
        <Demo label="Action dock: single">
          <div className="h-10" />
          <ActionDock>
            <Button size="lg">Record actual work</Button>
          </ActionDock>
        </Demo>
        <Demo label="Action dock: split">
          <div className="h-10" />
          <ActionDock split>
            <Button size="lg" variant="secondary">
              Copy day
            </Button>
            <Button size="lg" icon={Plus}>
              Plan work
            </Button>
          </ActionDock>
        </Demo>
      </DockPlacementContext.Provider>

      <Demo label="Action dock: form footer">
        <DockPlacementContext.Provider value="form">
          <ActionDock split>
            <Button size="lg" variant="tertiary">
              Cancel
            </Button>
            <Button size="lg">Save trip</Button>
          </ActionDock>
        </DockPlacementContext.Provider>
      </Demo>

      <Demo label="Bottom navigation (Today active)">
        <BottomNav fixed={false} currentPath="/app" />
      </Demo>
    </section>
  )
}
