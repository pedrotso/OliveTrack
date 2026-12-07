import { createContext, useContext, useLayoutEffect } from 'react'

/**
 * Lets a page inside WorkspaceLayout switch off parts of the shell while it is mounted.
 * - Detail pages render <PageHeader>, which hides the AppBar and takes its place.
 * - <FormScreen> hides the AppBar, OfflineBar and BottomNav (it shows its own header and offline bar).
 * - Any other page can call useHideAppBar() or useHideChrome(part) directly.
 * Hiding is reference-counted, so nested or overlapping callers are safe.
 */
export type ChromePart = 'appBar' | 'offlineBar' | 'bottomNav'

export interface ShellControls {
  /** Hides a part until the returned function is called. */
  hide: (part: ChromePart) => () => void
  /** Element in the sticky top area where <PageHeader> renders itself. */
  headerSlot: HTMLElement | null
  /** Element in the fixed bottom area, just above the BottomNav, where <ActionDock> renders itself. */
  dockSlot: HTMLElement | null
}

export const ShellContext = createContext<ShellControls | null>(null)

export function useShellControls(): ShellControls | null {
  return useContext(ShellContext)
}

/** Hides one part of the shell while the calling component is mounted. No-op outside the shell. */
export function useHideChrome(part: ChromePart) {
  const hide = useContext(ShellContext)?.hide
  // Layout effect so the hidden part never paints for a frame.
  useLayoutEffect(() => hide?.(part), [hide, part])
}

/** For screens that show their own header instead of the campaign switcher. */
export function useHideAppBar() {
  useHideChrome('appBar')
}

/**
 * Where an <ActionDock> sits: above the bottom navigation (tab and detail screens, the default),
 * at the bottom of a <FormScreen>, or in the normal flow (component catalogue).
 */
export type DockPlacement = 'above-nav' | 'form' | 'inline'

export const DockPlacementContext = createContext<DockPlacement>('above-nav')

export function useDockPlacement(): DockPlacement {
  return useContext(DockPlacementContext)
}
