/** Two initials from the first and last word: "Maria José Fernandes" → "MF". */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const last = words.length > 1 ? words[words.length - 1][0] : ''
  return `${words[0][0]}${last}`.toUpperCase()
}

/** 38 px initials circle. Decorative: the name must also be written next to it. */
export function Avatar({ name, className = '' }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`grid size-[38px] shrink-0 place-items-center rounded-full bg-olival-100 text-[14px] font-bold text-olival-700 ${className}`}
    >
      {initials(name)}
    </span>
  )
}
