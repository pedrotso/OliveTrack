// Temporary page body for the P5 skeleton. Each page replaces it once the design is approved
// (see docs/design/plano-design-p5.md).
export default function PagePlaceholder({ title, issue, refs }: { title: string; issue: string; refs: string[] }) {
  return (
    <section>
      <h1 className="text-2xl font-semibold text-stone-950">{title}</h1>
      <p className="mt-2 text-sm text-stone-600">
        {issue} · {refs.join(' · ')}
      </p>
    </section>
  )
}
