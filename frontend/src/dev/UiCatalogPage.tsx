import ControlsCatalog from '../components/ui/catalog/ControlsCatalog'
import FeedbackCatalog from '../components/ui/catalog/FeedbackCatalog'
import ShellCatalog from '../components/shell/ShellCatalog'

// Development-only page at /app/dev/ui to compare the components with docs/design/mockups-p5.html.
export default function UiCatalogPage() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-12 px-4 py-8">
      <h1 className="font-display text-title font-bold">Component catalogue</h1>
      <ControlsCatalog />
      <FeedbackCatalog />
      <ShellCatalog />
    </main>
  )
}
