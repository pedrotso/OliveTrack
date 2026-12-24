import { useCallback, useLayoutEffect, useMemo, useState } from 'react'
import { Outlet } from 'react-router-dom'
import AppBar from '../components/shell/AppBar'
import BottomNav from '../components/shell/BottomNav'
import OfflineBar from '../components/shell/OfflineBar'
import { CurrentCampaignProvider } from '../components/shell/CurrentCampaign'
import { ShellContext, type ChromePart, type ShellControls } from '../components/shell/shellContext'

/**
 * Mobile workspace shell (docs/design/mockups-p5.html, "Esqueletos de ecrã"):
 *
 *   sticky top    AppBar (campaign switcher + sync summary)  — or the page's <PageHeader>
 *                 OfflineBar (only while offline)
 *   <main>        one column, max 32rem, the routed page
 *   fixed bottom  the page's <ActionDock> (if any) above BottomNav
 *
 * Tab screens show the AppBar. Detail screens render <PageHeader>, which hides the AppBar while
 * mounted and portals itself into the top slot. Create/edit screens render <FormScreen>, which covers
 * the whole shell and hides the AppBar, OfflineBar and BottomNav. See components/shell/shellContext.ts.
 */
export default function WorkspaceLayout() {
  const [hidden, setHidden] = useState<Record<ChromePart, number>>({ appBar: 0, offlineBar: 0, bottomNav: 0 })
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null)
  const [dockSlot, setDockSlot] = useState<HTMLElement | null>(null)
  const [bottomArea, setBottomArea] = useState<HTMLElement | null>(null)
  const [bottomHeight, setBottomHeight] = useState(0)

  const hide = useCallback((part: ChromePart) => {
    setHidden((h) => ({ ...h, [part]: h[part] + 1 }))
    return () => setHidden((h) => ({ ...h, [part]: h[part] - 1 }))
  }, [])
  const controls = useMemo<ShellControls>(() => ({ hide, headerSlot, dockSlot }), [hide, headerSlot, dockSlot])

  // The bottom area (dock + navigation) grows with text zoom and wrapped labels; measure it so the
  // last item of every page can scroll clear of it.
  useLayoutEffect(() => {
    if (!bottomArea) return
    const measure = () => setBottomHeight(bottomArea.offsetHeight)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bottomArea)
    return () => observer.disconnect()
  }, [bottomArea])

  const showNav = hidden.bottomNav === 0

  return (
    <ShellContext.Provider value={controls}>
      <CurrentCampaignProvider>
        <div className="min-h-dvh bg-pedra">
          <div className="sticky top-0 z-30">
            {hidden.appBar === 0 && <AppBar />}
            <div ref={setHeaderSlot} />
            {hidden.offlineBar === 0 && <OfflineBar />}
          </div>
          <main
            className="mx-auto flex w-full max-w-lg flex-col gap-3 pt-3.5 pr-[max(14px,env(safe-area-inset-right))] pl-[max(14px,env(safe-area-inset-left))]"
            style={{ paddingBottom: `${bottomHeight + 16}px` }}
          >
            <Outlet />
          </main>
          <div
            ref={setBottomArea}
            className={`pointer-events-none fixed inset-x-0 bottom-0 z-30 ${showNav ? '' : 'pb-[env(safe-area-inset-bottom)]'}`}
          >
            <div ref={setDockSlot} />
            {showNav && (
              <div className="pointer-events-auto">
                <BottomNav fixed={false} />
              </div>
            )}
          </div>
        </div>
      </CurrentCampaignProvider>
    </ShellContext.Provider>
  )
}
