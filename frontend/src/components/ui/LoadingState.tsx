import { Skeleton } from './Skeleton'

interface LoadingStateProps {
  /** Visible and announced text, e.g. "Loading deliveries…". */
  label?: string
  /** Number of placeholder cards. */
  rows?: number
  className?: string
}

/** Placeholder cards shaped like a list of records, with a status message for screen readers. */
export function LoadingState({ label = 'Loading…', rows = 3, className = '' }: LoadingStateProps) {
  return (
    <div role="status" aria-live="polite" className={`flex flex-col gap-3 ${className}`}>
      <p className="text-small text-muted">{label}</p>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex flex-col gap-2.5 rounded-card border border-line bg-surface px-4 py-3.5">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
          <div className="flex justify-between gap-3">
            <Skeleton className="h-6 w-1/3" />
            <Skeleton className="h-6 w-1/4 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  )
}
