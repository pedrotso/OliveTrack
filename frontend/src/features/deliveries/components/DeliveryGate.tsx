import type { ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { useCurrentCampaign } from '../../../components/shell/currentCampaignContext'
import { InlineAlert } from '../../../components/ui/InlineAlert'
import type { Campaign, Delivery } from '../../../mocks/types'
import { paths } from '../lib/deliveryData'
import { useDeliveryData, type DeliveryData } from '../lib/useDeliveryData'
import { FormBlocked, FormLoadError, FormLoading } from './FormStates'

interface DeliveryGateProps {
  title: string
  children: (props: { delivery: Delivery; data: DeliveryData; campaign: Campaign | undefined }) => ReactNode
}

/** Loads the trip of a ticket, analysis or value form; shows loading, error and "not found" in a form screen. */
export function DeliveryGate({ title, children }: DeliveryGateProps) {
  const { deliveryId = '' } = useParams()
  const { campaigns } = useCurrentCampaign()
  const { data, isLoading, isError, refetch } = useDeliveryData()
  const closeTo = paths.detail(deliveryId)

  if (isLoading) return <FormLoading title={title} closeTo={closeTo} />
  if (isError) return <FormLoadError title={title} closeTo={closeTo} onRetry={refetch} />
  const delivery = data.deliveries.find((d) => d.id === deliveryId)
  if (!delivery)
    return (
      <FormBlocked title={title} closeTo={paths.list} backLabel="Back to deliveries">
        <InlineAlert tone="warn" title="Trip not found">
          It may have been deleted on another phone.
        </InlineAlert>
      </FormBlocked>
    )
  return <>{children({ delivery, data, campaign: campaigns.find((c) => c.id === delivery.campaignId) })}</>
}
