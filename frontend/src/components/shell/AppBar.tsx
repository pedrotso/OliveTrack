import CampaignSwitcher from './CampaignSwitcher'
import SyncSummary from './SyncSummary'

/** Top bar of the tab screens: campaign switcher on the left, sync summary on the right. */
export default function AppBar() {
  return (
    <header className="border-b border-line bg-surface pt-[calc(6px+env(safe-area-inset-top))] pr-[max(12px,env(safe-area-inset-right))] pb-2.5 pl-[max(16px,env(safe-area-inset-left))]">
      <div className="mx-auto flex max-w-lg flex-wrap items-center justify-between gap-2">
        <CampaignSwitcher />
        <SyncSummary />
      </div>
    </header>
  )
}
