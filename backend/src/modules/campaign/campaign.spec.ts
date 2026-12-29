import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import type { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import type { WorkspaceService } from "../workspace/workspace.service";
import { CampaignService } from "./campaign.service";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const PROPERTY_ID = "22222222-2222-4222-8222-222222222222";
const PARCEL_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "44444444-4444-4444-8444-444444444444";
const NOW = new Date("2026-12-29T10:00:00.000Z");

type CampaignRecord = Prisma.HarvestCampaignGetPayload<{
  include: { coverage: { select: { propertyId: true; parcelId: true } } };
}>;

function campaign(
  overrides: Partial<CampaignRecord> = {},
): CampaignRecord {
  return {
    id: "55555555-5555-4555-8555-555555555555",
    workspaceId: WORKSPACE_ID,
    createdByUserId: USER_ID,
    name: "Harvest 2026",
    plannedStartDate: new Date("2026-10-01T00:00:00.000Z"),
    actualStartDate: null,
    actualEndDate: null,
    archivedAt: null,
    lifecycleStatus: "planned",
    createdAt: NOW,
    updatedAt: NOW,
    revision: 1,
    coverage: [{ propertyId: PROPERTY_ID, parcelId: null }],
    ...overrides,
  };
}

function createAuth(): AuthenticatedSessionContext {
  return {
    session: {
      id: "66666666-6666-4666-8666-666666666666",
      deviceLabel: null,
      lastValidatedAt: NOW,
      offlineExpiresAt: NOW,
      expiresAt: NOW,
    },
    user: {
      id: USER_ID,
      name: "Test User",
      normalisedEmail: "user@example.test",
      emailVerifiedAt: NOW,
      accountStatus: "active",
      systemRole: "standard",
    },
  };
}

function createService({
  role = "manager",
  propertyIds = [PROPERTY_ID],
  current = campaign(),
  result = campaign(),
  campaignRows = [campaign()],
  assertWorkspaceAccess = vi.fn().mockResolvedValue(undefined),
  propertyRows = [{ id: PROPERTY_ID }],
  parcelRows = [],
  updateCount = 1,
}: {
  role?: "owner" | "manager";
  propertyIds?: string[];
  current?: CampaignRecord | null;
  result?: CampaignRecord;
  campaignRows?: CampaignRecord[];
  assertWorkspaceAccess?: ReturnType<typeof vi.fn>;
  propertyRows?: Array<{ id: string }>;
  parcelRows?: Array<{ id: string; propertyId: string }>;
  updateCount?: number;
} = {}) {
  const campaignFindMany = vi.fn().mockResolvedValue(campaignRows);
  const campaignFindFirst = vi.fn().mockResolvedValue(current);
  const campaignFindUnique = vi.fn().mockResolvedValue(current);
  const campaignCreate = vi.fn().mockResolvedValue(result);
  const campaignUpdateMany = vi.fn().mockResolvedValue({ count: updateCount });
  const txCampaignFindUnique = vi.fn().mockResolvedValue(result);
  const tx = {
    property: { findMany: vi.fn().mockResolvedValue(propertyRows) },
    parcel: { findMany: vi.fn().mockResolvedValue(parcelRows) },
    harvestCampaign: {
      create: campaignCreate,
      updateMany: campaignUpdateMany,
      findUnique: txCampaignFindUnique,
    },
    campaignCoverage: {
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      createMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = {
    harvestCampaign: {
      findMany: campaignFindMany,
      findFirst: campaignFindFirst,
      findUnique: campaignFindUnique,
      updateMany: campaignUpdateMany,
    },
    $transaction: vi.fn(
      async (callback: (transaction: typeof tx) => Promise<unknown>) =>
        callback(tx),
    ),
  } as unknown as PrismaService;
  const workspaceService = {
    resolveAuthorisedPropertyIds: vi.fn().mockResolvedValue({
      allProperties: role === "owner",
      propertyIds: role === "owner" ? [] : propertyIds,
    }),
    assertWorkspaceAccess,
  } as unknown as WorkspaceService;

  return {
    service: new CampaignService(prisma, workspaceService),
    prisma,
    tx,
    workspaceService,
    campaignFindMany,
    campaignFindFirst,
    campaignFindUnique,
    campaignCreate,
    campaignUpdateMany,
    assertWorkspaceAccess,
  };
}

describe("CampaignService", () => {
  it("limits manager reads to granted properties and hides other coverage rows", async () => {
    const row = campaign({
      coverage: [
        { propertyId: PROPERTY_ID, parcelId: null },
        { propertyId: "77777777-7777-4777-8777-777777777777", parcelId: null },
      ],
    });
    const { service, campaignFindMany, workspaceService } = createService({
      campaignRows: [row],
    });

    const result = await service.list(WORKSPACE_ID, createAuth());

    expect(workspaceService.resolveAuthorisedPropertyIds).toHaveBeenCalledWith(
      expect.any(Object),
      WORKSPACE_ID,
      "campaign.consult",
    );
    expect(campaignFindMany).toHaveBeenCalledWith({
      where: {
        workspaceId: WORKSPACE_ID,
        coverage: { some: { propertyId: { in: [PROPERTY_ID] } } },
      },
      include: expect.any(Object),
      orderBy: [{ plannedStartDate: "desc" }, { id: "asc" }],
    });
    expect(result[0].coverage).toEqual([{ propertyId: PROPERTY_ID, parcelId: null }]);
  });

  it("requires create and coverage grants before persisting a campaign", async () => {
    const { service, campaignCreate, assertWorkspaceAccess } = createService();

    const result = await service.create(WORKSPACE_ID, createAuth(), {
      name: "Harvest 2026",
      plannedStartDate: "2026-10-01",
      coverage: [{ propertyId: PROPERTY_ID, parcelId: null }],
    });

    expect(assertWorkspaceAccess).toHaveBeenNthCalledWith(1, createAuth(), WORKSPACE_ID, {
      operationCode: "campaign.create",
      propertyId: PROPERTY_ID,
    });
    expect(assertWorkspaceAccess).toHaveBeenNthCalledWith(2, createAuth(), WORKSPACE_ID, {
      operationCode: "campaign.coverage.manage",
      propertyId: PROPERTY_ID,
    });
    expect(campaignCreate).toHaveBeenCalledOnce();
    expect(result.lifecycleStatus).toBe("planned");
    expect(result.coverage).toEqual([{ propertyId: PROPERTY_ID, parcelId: null }]);
  });

  it("does not write when create permission is denied", async () => {
    const assertWorkspaceAccess = vi
      .fn()
      .mockRejectedValue(new ForbiddenException());
    const { service, prisma, campaignCreate } = createService({
      assertWorkspaceAccess,
    });

    await expect(
      service.create(WORKSPACE_ID, createAuth(), {
        name: "Harvest 2026",
        plannedStartDate: "2026-10-01",
        coverage: [{ propertyId: PROPERTY_ID, parcelId: null }],
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(campaignCreate).not.toHaveBeenCalled();
  });

  it("rejects a parcel linked to a different property before campaign creation", async () => {
    const { service, campaignCreate } = createService({
      parcelRows: [{ id: PARCEL_ID, propertyId: "77777777-7777-4777-8777-777777777777" }],
    });

    await expect(
      service.create(WORKSPACE_ID, createAuth(), {
        name: "Harvest 2026",
        plannedStartDate: "2026-10-01",
        coverage: [{ propertyId: PROPERTY_ID, parcelId: PARCEL_ID }],
      }),
    ).rejects.toThrow(BadRequestException);
    expect(campaignCreate).not.toHaveBeenCalled();
  });

  it("rejects stale updates and invalid lifecycle transitions", async () => {
    const stale = createService({ updateCount: 0 });
    await expect(
      stale.service.update(WORKSPACE_ID, campaign().id, createAuth(), {
        baseRevision: 1,
        name: "Renamed",
      }),
    ).rejects.toThrow(ConflictException);

    const notStarted = createService();
    await expect(
      notStarted.service.close(WORKSPACE_ID, campaign().id, createAuth(), {
        baseRevision: 1,
        actualEndDate: "2026-10-02",
      }),
    ).rejects.toThrow(ConflictException);
  });

  it("rejects closing a campaign before its actual start date", async () => {
    const startedCampaign = campaign({
      lifecycleStatus: "in_progress",
      actualStartDate: new Date("2026-10-10T00:00:00.000Z"),
      revision: 2,
    });
    const { service, campaignUpdateMany } = createService({
      current: startedCampaign,
    });

    await expect(
      service.close(WORKSPACE_ID, startedCampaign.id, createAuth(), {
        baseRevision: 2,
        actualEndDate: "2026-10-09",
      }),
    ).rejects.toThrow(BadRequestException);
    expect(campaignUpdateMany).not.toHaveBeenCalled();
  });
});
