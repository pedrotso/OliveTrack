import { describe, expect, it } from 'vitest'
import {
  p5ParcelCreateSchema,
  p5ParcelUpdateSchema,
  p5CampaignCreateSchema,
  p5CampaignUpdateSchema,
  p5PropertyCreateSchema,
  p5PropertyUpdateSchema,
  p5TicketValuationCreateSchema,
  p5TicketValuationSchema,
  p5WorkerCreateSchema,
  p5WorkerUpdateSchema,
  p5WorkBreakCreateSchema,
} from '@app/shared'

describe('shared P5 contracts', () => {
  it('requires complete worker identity and an explanation for other ID types', () => {
    const result = p5WorkerCreateSchema.safeParse({
      fullName: 'A Worker',
      telephone: '000123',
      officialIdType: 'other',
      officialIdCountry: 'ES',
      officialIdNumber: '000-01',
      officialIdDescription: 'Passport',
      fiscalId: null,
      capabilityDescription: null,
      notes: null,
      canOperateMachinery: false,
    })
    expect(result.success).toBe(true)
    expect(p5WorkerCreateSchema.safeParse({
      fullName: 'A Worker',
      telephone: '000123',
      officialIdType: 'other',
      officialIdCountry: 'ES',
      officialIdNumber: '000-01',
      officialIdDescription: null,
      fiscalId: null,
      capabilityDescription: null,
      notes: null,
      canOperateMachinery: false,
    }).success).toBe(false)
  })

  it('validates worker patches without allowing empty or inconsistent identity updates', () => {
    expect(p5WorkerUpdateSchema.safeParse({
      baseRevision: 1,
      notes: null,
    }).success).toBe(true)
    expect(p5WorkerUpdateSchema.safeParse({ baseRevision: 1 }).success).toBe(false)
    expect(p5WorkerUpdateSchema.safeParse({
      baseRevision: 1,
      officialIdType: 'other',
    }).success).toBe(false)
  })

  it('defaults optional property and parcel metadata and rejects empty patches', () => {
    expect(p5PropertyCreateSchema.parse({
      name: 'Finca',
      textualLocation: 'Jaen',
    })).toMatchObject({
      declaredAreaHa: null,
      oliveVarieties: null,
    })
    expect(p5ParcelCreateSchema.parse({ name: 'Parcela' })).toMatchObject({
      declaredAreaHa: null,
      oliveVarieties: null,
    })
    expect(p5PropertyUpdateSchema.safeParse({ baseRevision: 1 }).success).toBe(false)
    expect(p5ParcelUpdateSchema.safeParse({ baseRevision: 1 }).success).toBe(false)
  })

  it('requires valid, non-overlapping campaign coverage and a non-empty update', () => {
    const propertyId = '00000000-0000-4000-8000-000000000001'
    const parcelId = '00000000-0000-4000-8000-000000000002'
    const input = {
      name: 'Harvest 2026',
      plannedStartDate: '2026-10-01',
      coverage: [{ propertyId, parcelId: null }],
    }

    expect(p5CampaignCreateSchema.safeParse(input).success).toBe(true)
    expect(p5CampaignCreateSchema.safeParse({ ...input, coverage: [] }).success).toBe(false)
    expect(p5CampaignCreateSchema.safeParse({
      ...input,
      coverage: [
        { propertyId, parcelId: null },
        { propertyId, parcelId },
      ],
    }).success).toBe(false)
    expect(p5CampaignCreateSchema.safeParse({
      ...input,
      coverage: [input.coverage[0], input.coverage[0]],
    }).success).toBe(false)
    expect(p5CampaignUpdateSchema.safeParse({ baseRevision: 1 }).success).toBe(false)
  })

  it('requires a report date for new valuations but accepts legacy valuations without one', () => {
    const valuation = {
      ticketId: '00000000-0000-4000-8000-000000000001',
      amount: '12.30',
      currency: 'EUR',
      valuationStatus: 'provisional',
      sourceReference: null,
      observations: null,
    }
    expect(p5TicketValuationCreateSchema.safeParse({ ...valuation, reportedDate: '2026-12-10' }).success).toBe(true)
    expect(p5TicketValuationCreateSchema.safeParse(valuation).success).toBe(false)
    expect(p5TicketValuationSchema.safeParse({
      ...valuation,
      id: '00000000-0000-4000-8000-000000000002',
      workspaceId: '00000000-0000-4000-8000-000000000003',
      revision: 1,
      createdAt: '2026-12-10T12:00:00Z',
      updatedAt: '2026-12-10T12:00:00Z',
      reportedDate: null,
    }).success).toBe(true)
  })

  it('rejects breaks whose end is not after their start', () => {
    expect(p5WorkBreakCreateSchema.safeParse({
      attendanceId: '00000000-0000-4000-8000-000000000001',
      workerId: '00000000-0000-4000-8000-000000000002',
      breakStart: '2026-12-10T12:00:00Z',
      breakEnd: '2026-12-10T11:00:00Z',
      captureTimezone: 'Europe/Madrid',
      countsAsWork: false,
    }).success).toBe(false)
  })
})
