/** Grey placeholder block. Set the size with className (e.g. "h-5 w-2/3"). Hidden from screen readers. */
export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden="true" className={`animate-pulse rounded-lg bg-disabled motion-reduce:animate-none ${className}`} />
}
