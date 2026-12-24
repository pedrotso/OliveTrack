import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Archive, ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react'
import PageHeader from '../../../components/shell/PageHeader'
import ActionDock from '../../../components/shell/ActionDock'
import { Button, IconButton } from '../../../components/ui/Button'
import { Card } from '../../../components/ui/Card'
import { ConfirmSheet } from '../../../components/ui/ConfirmSheet'
import { EmptyState } from '../../../components/ui/EmptyState'
import { ErrorState } from '../../../components/ui/ErrorState'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import { KeyValueList } from '../../../components/ui/KeyValueList'
import { ListRow } from '../../../components/ui/ListRow'
import { LoadingState } from '../../../components/ui/LoadingState'
import { RecordCard } from '../../../components/ui/RecordCard'
import { CampaignStatusTag } from '../../../components/ui/StatusTag'
import { SyncStamp } from '../../../components/ui/SyncStamp'
import { useToast } from '../../../components/ui/toastContext'
import { useRemoveRecord, useSaveRecord } from '../../../data/hooks'
import { usePermission, useSession } from '../../../data/session'
import type { Campaign, Parcel, Property } from '../../../mocks/types'
import { ArchivedLabel, NeedsConnection, NotAvailable, SectionHeading } from '../components/PropertyBits'
import {
  areaText,
  campaignsCovering,
  inScope,
  joinReasons,
  parcelBlockers,
  plural,
  propertyBlockers,
  useDependents,
  useStructure,
  type Dependents,
} from '../lib/propertyData'

type Sheet = 'archive' | 'reactivate' | 'delete' | null

function coverageText(campaign: Campaign, propertyId: string, parcels: Parcel[]): string {
  const cov = campaign.coverage.find((c) => c.propertyId === propertyId)
  if (!cov || cov.parcelIds === null) return 'Whole property'
  const names = cov.parcelIds.map((id) => parcels.find((p) => p.id === id)?.name ?? 'Unknown parcel')
  return `${names.length === 1 ? 'Parcel' : 'Parcels'} ${names.join(', ')}`
}

function ParcelCard({ parcel, canManage, propertyArchived }: { parcel: Parcel; canManage: boolean; propertyArchived: boolean }) {
  const variety = parcel.variety ?? 'Variety not recorded'
  return (
    <li>
      <RecordCard
        sync={parcel.sync}
        to={canManage ? `/app/properties/${parcel.propertyId}/parcels/${parcel.id}/edit` : undefined}
        footer={parcel.archived ? <ArchivedLabel /> : undefined}
      >
        <h3 className="font-bold break-words">{parcel.name}</h3>
        <p className="-mt-1 text-small text-muted">
          {areaText(parcel.declaredAreaHa)} · {variety}
          {propertyArchived && !parcel.archived && ' · unavailable while the property is archived'}
        </p>
      </RecordCard>
    </li>
  )
}

/** UC-05: consult a property, its parcels and campaigns; archive, reactivate or delete it (A1–A6). */
export default function PropertyDetailPage() {
  const { propertyId = '' } = useParams()
  const navigate = useNavigate()
  const { showToast } = useToast()
  const { user, online } = useSession()
  const canManage = usePermission('properties.manage')
  const structure = useStructure()
  const dependents = useDependents()
  const saveProperty = useSaveRecord('properties')
  const removeProperty = useRemoveRecord('properties')
  const removeParcel = useRemoveRecord('parcels')
  const [sheet, setSheet] = useState<Sheet>(null)
  const [failed, setFailed] = useState<string | null>(null)

  const header = (property?: Property) => (
    <PageHeader
      title="Property"
      backTo="/app/properties"
      backLabel="Back to properties"
      actions={
        property && canManage ? (
          <IconButton
            icon={Pencil}
            label={online ? 'Edit property' : 'Edit property (needs a connection)'}
            disabled={!online}
            onClick={() => navigate(`/app/properties/${property.id}/edit`)}
          />
        ) : undefined
      }
    />
  )

  if (structure.isPending || dependents.isPending)
    return (
      <>
        {header()}
        <LoadingState label="Loading property…" rows={2} />
      </>
    )
  if (structure.isError || dependents.isError || !structure.properties || !structure.parcels || !dependents.data)
    return (
      <>
        {header()}
        <ErrorState
          title="Couldn't load this property"
          action={
            <Button
              onClick={() => {
                structure.refetch()
                dependents.refetch()
              }}
            >
              Try again
            </Button>
          }
        >
          Check the connection and try again.
        </ErrorState>
      </>
    )

  const property = structure.properties.find((p) => p.id === propertyId)
  if (!property || !inScope(user, property.id))
    return (
      <>
        {header()}
        <NotAvailable what="Property" backTo="/app/properties" backLabel="Back to properties" />
      </>
    )

  const deps: Dependents = dependents.data
  const parcels = structure.parcels
    .filter((p) => p.propertyId === property.id)
    .sort((a, b) => Number(a.archived) - Number(b.archived) || a.name.localeCompare(b.name, 'es'))
  const activeParcels = parcels.filter((p) => !p.archived)
  const campaigns = campaignsCovering(property.id, deps.campaigns)
  const reasons = propertyBlockers(property.id, deps)
  // Parcels go with the property only when nothing depends on any of them either.
  const parcelsInUse = parcels.filter((p) => parcelBlockers(p, deps).length > 0)
  const canDelete = reasons.length === 0 && parcelsInUse.length === 0
  const busy = saveProperty.isPending || removeProperty.isPending || removeParcel.isPending

  async function setArchived(archived: boolean) {
    setFailed(null)
    try {
      await saveProperty.mutateAsync({ ...property!, archived })
      showToast(archived ? 'Property archived' : 'Property reactivated')
    } catch {
      setFailed(archived ? "Couldn't archive the property. Check the connection and try again." : "Couldn't reactivate the property. Check the connection and try again.")
    }
    setSheet(null)
  }

  async function deleteProperty() {
    setFailed(null)
    try {
      for (const parcel of parcels) await removeParcel.mutateAsync(parcel.id)
      await removeProperty.mutateAsync(property!.id)
      showToast('Property deleted')
      navigate('/app/properties', { replace: true })
    } catch {
      setFailed("Couldn't delete the property. Check the connection and try again.")
      setSheet(null)
    }
  }

  const manageDisabled = !online || busy

  return (
    <>
      {header(property)}

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {property.archived && <ArchivedLabel />}
          <SyncStamp state={property.sync} />
        </div>
        <h2 className="font-display text-title font-bold break-words">{property.name}</h2>
      </div>

      {property.archived && (
        <InlineAlert tone="info" icon={Archive} title="This property is archived">
          It is not available for new campaigns, plans, work or deliveries. Its history is kept.
        </InlineAlert>
      )}
      {canManage && !online && <NeedsConnection>You can consult this property offline. Changing, archiving or deleting it needs a connection.</NeedsConnection>}
      {failed && (
        <InlineAlert tone="err" role="alert">
          {failed}
        </InlineAlert>
      )}

      <KeyValueList
        items={[
          { label: 'Municipality', value: property.municipality ?? 'Not recorded' },
          { label: 'Declared area', value: property.declaredAreaHa === null ? 'Not yet known' : areaText(property.declaredAreaHa) },
          { label: 'Parcels', value: activeParcels.length ? plural(activeParcels.length, 'active parcel') : 'None' },
          { label: 'Status', value: property.archived ? 'Archived' : 'Active' },
          { label: 'Notes', value: property.notes ?? 'No notes' },
        ]}
      />

      <SectionHeading>
        Parcels
      </SectionHeading>
      {parcels.length === 0 ? (
        <EmptyState title="No parcels" headingLevel="h3">
          Parcels are optional. Work and deliveries can be recorded for the whole property.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-3" aria-label="Parcels">
          {parcels.map((parcel) => (
            <ParcelCard key={parcel.id} parcel={parcel} canManage={canManage} propertyArchived={property.archived} />
          ))}
        </ul>
      )}

      <SectionHeading>Campaigns</SectionHeading>
      {campaigns.length === 0 ? (
        <p className="text-small text-muted">No campaign covers this property yet.</p>
      ) : (
        <Card flush>
          <ul className="divide-y divide-line">
            {campaigns.map((c) => (
              <li key={c.id}>
                <ListRow
                  to={`/app/campaigns/${c.id}`}
                  title={c.name}
                  meta={coverageText(c, property.id, parcels)}
                  trailing={<CampaignStatusTag status={c.status} />}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {canManage && (
        <>
          <SectionHeading>Manage property</SectionHeading>
          {!property.archived && (
            <Button variant="secondary" icon={Archive} block disabled={manageDisabled} onClick={() => setSheet('archive')}>
              Archive property
            </Button>
          )}
          {canDelete ? (
            <Button variant="danger" icon={Trash2} block disabled={manageDisabled} onClick={() => setSheet('delete')}>
              Delete property
            </Button>
          ) : (
            <p className="text-small text-muted">
              This property can't be deleted because{' '}
              {reasons.length ? `it is used by ${joinReasons(reasons)}` : `${plural(parcelsInUse.length, 'parcel')} ${parcelsInUse.length === 1 ? 'is' : 'are'} in use`}.
              {property.archived ? ' It stays archived with its history.' : ' Archive it instead: its history is kept.'}
            </p>
          )}
          {!online && <p className="-mt-1 text-small text-muted">Needs a connection.</p>}
        </>
      )}

      {canManage && (
        <ActionDock>
          {property.archived ? (
            <Button size="lg" icon={ArchiveRestore} disabled={manageDisabled} onClick={() => setSheet('reactivate')}>
              {online ? 'Reactivate property' : 'Reactivate · needs a connection'}
            </Button>
          ) : (
            <Button
              size="lg"
              icon={Plus}
              disabled={!online}
              onClick={() => navigate(`/app/properties/${property.id}/parcels/new`)}
            >
              {online ? 'Add parcel' : 'Add parcel · needs a connection'}
            </Button>
          )}
        </ActionDock>
      )}

      <ConfirmSheet
        open={sheet === 'archive'}
        title={`Archive ${property.name}?`}
        consequence={`It leaves the usual lists and can't be used for new campaigns, plans, work or deliveries${
          activeParcels.length ? `, nor can ${activeParcels.length === 1 ? 'its parcel' : `its ${activeParcels.length} parcels`}` : ''
        }. Its history is kept and you can reactivate it later.`}
        confirmLabel="Archive property"
        cancelLabel="Keep active"
        busy={saveProperty.isPending}
        onConfirm={() => void setArchived(true)}
        onCancel={() => setSheet(null)}
      />
      <ConfirmSheet
        open={sheet === 'reactivate'}
        title={`Reactivate ${property.name}?`}
        consequence="It becomes available again for new campaigns, plans, work and deliveries. Parcels you archived separately stay archived."
        confirmLabel="Reactivate property"
        cancelLabel="Keep archived"
        busy={saveProperty.isPending}
        onConfirm={() => void setArchived(false)}
        onCancel={() => setSheet(null)}
      />
      <ConfirmSheet
        open={sheet === 'delete'}
        destructive
        title={`Delete ${property.name}?`}
        consequence={
          parcels.length
            ? `The property and ${parcels.length === 1 ? 'its parcel are' : `its ${parcels.length} parcels are`} removed for everyone. This can't be undone.`
            : "The property is removed for everyone. This can't be undone."
        }
        confirmLabel="Delete property"
        cancelLabel="Keep property"
        busy={removeProperty.isPending || removeParcel.isPending}
        onConfirm={() => void deleteProperty()}
        onCancel={() => setSheet(null)}
      />
    </>
  )
}
