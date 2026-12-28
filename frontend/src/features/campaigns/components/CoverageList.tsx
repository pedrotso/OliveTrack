import { Card } from '../../../components/ui/Card'
import { ListRow } from '../../../components/ui/ListRow'
import type { CampaignCoverage } from '../../../mocks/types'
import { coverageDetail, type Names } from '../lib/campaignRules'

/** Covered properties, each with "Whole property" or its parcels. Rows link to the property when `linked`. */
export function CoverageList({ coverage, names, linked = false }: { coverage: CampaignCoverage[]; names: Names; linked?: boolean }) {
  if (coverage.length === 0) {
    return <p className="text-small text-muted">No property or parcel is covered yet.</p>
  }
  return (
    <Card flush>
      <ul className="divide-y divide-line">
        {coverage.map((entry) => (
          <li key={entry.propertyId}>
            <ListRow
              title={names.property(entry.propertyId)}
              meta={coverageDetail(entry, names)}
              to={linked ? `/app/properties/${entry.propertyId}` : undefined}
            />
          </li>
        ))}
      </ul>
    </Card>
  )
}
