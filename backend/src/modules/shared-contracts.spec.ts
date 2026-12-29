import { describe, expect, it } from "vitest";
import {
  CURRENT_CLIENT_VERSION,
  CURRENT_PAYLOAD_VERSION,
  MAX_STORED_FILE_BYTES,
  calculatePeriodWorkedMinutes,
  computeCampaignIndicators,
  parseWithSchema,
  sourceAttachmentCreateSchema,
  ticketAdjustmentCreateSchema,
  validateSyncPushRequest,
  workPeriodCorrectSchema,
} from "@app/shared";

const PROP_1 = "00000000-0000-4000-8000-000000000010";
const CAMP_1 = "00000000-0000-4000-8000-000000000030";
const WORKER_A = "00000000-0000-4000-8000-000000000040";
const DEL_1 = "00000000-0000-4000-8000-000000000060";
const TICKET_1 = "00000000-0000-4000-8000-000000000070";
const FILE_1 = "00000000-0000-4000-8000-000000000080";
const OP_1 = "00000000-0000-4000-8000-000000000090";

describe("@app/shared server-side parity (P2.3)", () => {
  it("validates schemas and returns typed validation errors on invalid input", () => {
    const bad = parseWithSchema(workPeriodCorrectSchema, {
      baseRevision: 1,
      correctionReason: "",
      taskCode: "harvesting",
    });
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.error.code).toBe("VALIDATION_ERROR");
      expect(bad.error.issues.length).toBeGreaterThan(0);
    }

    expect(
      parseWithSchema(ticketAdjustmentCreateSchema, {
        ticketId: TICKET_1,
        adjustmentType: "penalty",
        reportedValue: "10.123",
        unit: "EUR",
      }).ok,
    ).toBe(false);

    expect(
      parseWithSchema(sourceAttachmentCreateSchema, {
        storedFileId: FILE_1,
        ticketId: TICKET_1,
        valuationId: TICKET_1,
      }).ok,
    ).toBe(false);
    expect(MAX_STORED_FILE_BYTES).toBe(10_000_000);
  });

  it("rejects unsupported sync payload versions recoverably without throwing", () => {
    const ok = validateSyncPushRequest({
      clientVersion: CURRENT_CLIENT_VERSION,
      payloadVersion: CURRENT_PAYLOAD_VERSION,
      deviceId: "server-test-device",
      operations: [
        {
          operationId: OP_1,
          entityType: "delivery",
          entityId: DEL_1,
          operationKind: "create",
          baseRevision: null,
          dependsOn: [],
          recordedAt: "2026-12-14T12:00:00Z",
          payload: { destinationName: "Coop" },
        },
      ],
    });
    expect(ok.ok).toBe(true);

    const unsupported = validateSyncPushRequest({
      clientVersion: "2020.01.0",
      payloadVersion: "2020-01-v1",
      deviceId: "server-test-device",
      operations: [
        {
          operationId: OP_1,
          entityType: "delivery",
          entityId: DEL_1,
          operationKind: "create",
          baseRevision: null,
          dependsOn: [],
          recordedAt: "2026-12-14T12:00:00Z",
          payload: { destinationName: "Coop" },
        },
      ],
    });
    expect(unsupported.ok).toBe(false);
    if (!unsupported.ok) {
      expect(unsupported.error.code).toBe("UNSUPPORTED_PAYLOAD_VERSION");
    }
  });

  it("computes the exact same worked minutes and campaign indicators on the backend", () => {
    expect(
      calculatePeriodWorkedMinutes(
        {
          workerId: WORKER_A,
          actualStart: "2026-12-14T08:00:00+01:00",
          actualEnd: "2026-12-14T18:00:00+01:00",
          taskCode: "harvesting",
        },
        [
          {
            workerId: WORKER_A,
            breakStart: "2026-12-14T12:00:00+01:00",
            breakEnd: "2026-12-14T13:00:00+01:00",
            countsAsWork: false,
          },
        ],
      ),
    ).toBe(540);

    const indicators = computeCampaignIndicators({
      campaignId: CAMP_1,
      businessTimezone: "Europe/Madrid",
      authorizedPropertyIds: "all",
      canConsultFinancial: false,
      attendances: [],
      assignments: [],
      workPeriods: [],
      breaks: [],
      deliveries: [
        {
          id: DEL_1,
          campaignId: CAMP_1,
          deliveryStatus: "delivered",
          deliveredAt: "2026-12-14T15:00:00+01:00",
          batches: [{ propertyId: PROP_1, parcelId: null, knownWeightKg: null }],
        },
      ],
      tickets: [{ id: TICKET_1, deliveryId: DEL_1, assignedWeightKg: "929" }],
      analyses: [{ deliveryId: DEL_1, yieldPercentage: "21.5" }],
      valuations: [
        {
          ticketId: TICKET_1,
          amount: "500.00",
          currency: "EUR",
          valuationStatus: "final",
        },
      ],
      generatedAt: "2026-12-14T18:00:00+01:00",
      lastSyncedAt: null,
    });

    expect(indicators.deliveries.assignedWeightKg).toBe("929");
    expect(indicators.deliveries.weightedYieldDisplayPct).toBe("21.50");
    expect(indicators.financial).toBeNull();
  });
});
