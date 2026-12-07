import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPinned, Plus } from 'lucide-react'
import PageHeader from '../../../components/shell/PageHeader'
import ActionDock from '../../../components/shell/ActionDock'
import { Button } from '../../../components/ui/Button'
import { Checkbox } from '../../../components/ui/Checkbox'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { LoadingState } from '../../../components/ui/LoadingState'
import { RecordCard } from '../../../components/ui/RecordCard'
import { usePermission, useSession } from '../../../data/session'
import type { Parcel, Property } from '../../../mocks/types'
import { ArchivedLabel, NeedsConnection, SectionHeading } from '../components/PropertyBits'
import { areaText, inScope, plural, useStructure } from '../lib/propertyData'

const byName = (a: Property, b: Property) => a.name.localeCompare(b.name, 'es')

function PropertyCard({ property, parcels }: { property: Property; parcels: Parcel[] }) {
  const active = parcels.filter((p) => p.propertyId === property.id && !p.archived).length
  return (
    <li>
      <RecordCard
        sync={property.sync}
        to={`/app/properties/${property.id}`}
        footer={<span className="text-small text-muted">{active ? plural(active, 'parcel') : 'No parcels'}</span>}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h3 className="min-w-0 font-bold break-words">{property.name}</h3>
          {property.archived && <ArchivedLabel />}
        </div>
        <p className="-mt-1 text-small text-muted">
          {property.municipality ?? 'Location not recorded'} · {areaText(property.declaredAreaHa)}
        </p>
      </RecordCard>
    </li>
  )
}

/** UC-05 steps 1–2: the properties in the user's scope, entry to create or open one. */
export default function PropertiesListPage() {
  const navigate = useNavigate()
  const { user, online } = useSession()
  const canManage = usePermission('properties.manage')
  const [showArchived, setShowArchived] = useState(false)
  const { properties, parcels, isPending, isError, refetch } = useStructure()

  const visible = (properties ?? []).filter((p) => inScope(user, p.id)).sort(byName)
  const active = visible.filter((p) => !p.archived)
  const archived = visible.filter((p) => p.archived)

  let content
  if (isPending) content = <LoadingState label="Loading properties…" />
  else if (isError || !parcels)
    content = (
      <ErrorState title="Couldn't load properties" action={<Button onClick={refetch}>Try again</Button>}>
        Check the connection and try again.
      </ErrorState>
    )
  else
    content = (
      <>
        {active.length === 0 ? (
          <EmptyState
            icon={MapPinned}
            title={archived.length ? 'No active properties' : 'No properties yet'}
          >
            {canManage
              ? 'Add the farms you harvest with "Add property". Parcels are optional.'
              : 'The owner has not shared any property with you yet.'}
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-3" aria-label="Active properties">
            {active.map((p) => (
              <PropertyCard key={p.id} property={p} parcels={parcels} />
            ))}
          </ul>
        )}

        {archived.length > 0 && (
          <Checkbox checked={showArchived} onChange={setShowArchived} label={`Show archived (${archived.length})`} />
        )}
        {showArchived && archived.length > 0 && (
          <>
            <SectionHeading>Archived</SectionHeading>
            <p className="-mt-2 text-small text-muted">Not available for new campaigns, plans, work or deliveries. Their history is kept.</p>
            <ul className="flex flex-col gap-3" aria-label="Archived properties">
              {archived.map((p) => (
                <PropertyCard key={p.id} property={p} parcels={parcels} />
              ))}
            </ul>
          </>
        )}
      </>
    )

  return (
    <>
      <PageHeader title="Properties" backTo="/app/more" />
      {canManage && !online && <NeedsConnection>You can consult properties offline. Adding or changing them needs a connection.</NeedsConnection>}
      {!isPending && !isError && visible.length > 0 && (
        <p className="text-small text-muted">
          {plural(active.length, 'active property', 'active properties')}
          {archived.length > 0 && ` · ${archived.length} archived`}
        </p>
      )}
      {content}
      {canManage && (
        <ActionDock>
          <Button size="lg" icon={Plus} disabled={!online} onClick={() => navigate('/app/properties/new')}>
            {online ? 'Add property' : 'Add property · needs a connection'}
          </Button>
        </ActionDock>
      )}
    </>
  )
}
