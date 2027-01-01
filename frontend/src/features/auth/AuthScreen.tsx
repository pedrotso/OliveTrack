import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { InlineAlert } from '../../components/ui/InlineAlert'

export function AuthScreen({ title, error, children }: { title: string; error?: string; children: ReactNode }) {
  return (
    <section className="flex w-full max-w-md flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight text-stone-950">{title}</h1>
      {error && <InlineAlert tone="err" role="alert" title="That didn't work">{error}</InlineAlert>}
      {children}
      <Link to="/" className="inline-flex font-semibold text-lime-900 underline">Back to home</Link>
    </section>
  )
}
