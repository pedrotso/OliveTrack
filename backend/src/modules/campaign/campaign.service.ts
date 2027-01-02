import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  type P5CampaignClose,
  type P5CampaignCreate,
  type P5CampaignStart,
  type P5CampaignUpdate,
} from "@app/shared";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { WorkspaceService } from "../workspace/workspace.service";
import { CampaignResponseDto } from "./campaign.dto";

const campaignInclude = {
  coverage: {
    select: { propertyId: true, parcelId: true },
    orderBy: [{ propertyId: "asc" as const }, { parcelId: "asc" as const }],
  },
} satisfies Prisma.HarvestCampaignInclude;

type CampaignWithCoverage = Prisma.HarvestCampaignGetPayload<{
  include: typeof campaignInclude;
}>;

@Injectable()
export class CampaignService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WorkspaceService) private readonly workspaceService: WorkspaceService,
  ) {}

  async list(workspaceId: string, auth: AuthenticatedSessionContext) {
    const scope = await this.workspaceService.resolveAuthorisedPropertyIds(
      auth,
      workspaceId,
      "campaign.consult",
    );
    const campaigns = await this.prisma.harvestCampaign.findMany({
      where: {
        workspaceId,
        ...(!scope.allProperties
          ? { coverage: { some: { propertyId: { in: scope.propertyIds } } } }
          : {}),
      },
      include: campaignInclude,
      orderBy: [{ plannedStartDate: "desc" }, { id: "asc" }],
    });
    return campaigns.map((campaign) =>
      this.toResponse(
        campaign,
        scope.allProperties ? undefined : scope.propertyIds,
      ),
    );
  }

  async get(
    workspaceId: string,
    campaignId: string,
    auth: AuthenticatedSessionContext,
  ) {
    const scope = await this.workspaceService.resolveAuthorisedPropertyIds(
      auth,
      workspaceId,
      "campaign.consult",
    );
    const campaign = await this.prisma.harvestCampaign.findFirst({
      where: {
        workspaceId,
        id: campaignId,
        ...(!scope.allProperties
          ? { coverage: { some: { propertyId: { in: scope.propertyIds } } } }
          : {}),
      },
      include: campaignInclude,
    });
    if (!campaign) {
      throw new NotFoundException("Campaign not found.");
    }
    return this.toResponse(
      campaign,
      scope.allProperties ? undefined : scope.propertyIds,
    );
  }

  async create(
    workspaceId: string,
    auth: AuthenticatedSessionContext,
    input: P5CampaignCreate,
  ) {
    const propertyIds = this.uniquePropertyIds(input.coverage);
    await this.authorizeProperties(
      auth,
      workspaceId,
      propertyIds,
      "campaign.create",
    );
    await this.authorizeProperties(
      auth,
      workspaceId,
      propertyIds,
      "campaign.coverage.manage",
    );

    const campaign = await this.prisma.$transaction(async (tx) => {
      await this.validateCoverage(tx, workspaceId, input.coverage);
      return tx.harvestCampaign.create({
        data: {
          workspaceId,
          createdByUserId: auth.user.id,
          name: input.name,
          plannedStartDate: this.toDate(input.plannedStartDate),
          coverage: {
            create: input.coverage.map(({ propertyId, parcelId }) => ({
              propertyId,
              parcelId,
            })),
          },
        },
        include: campaignInclude,
      });
    });
    return this.toResponse(campaign);
  }

  async update(
    workspaceId: string,
    campaignId: string,
    auth: AuthenticatedSessionContext,
    input: P5CampaignUpdate,
  ) {
    const current = await this.requireCampaign(workspaceId, campaignId);
    const nextCoverage =
      input.coverage ??
      current.coverage.map(({ propertyId, parcelId }) => ({ propertyId, parcelId }));
    const propertyIds = this.uniquePropertyIds([
      ...current.coverage,
      ...nextCoverage,
    ]);
    await this.authorizeProperties(
      auth,
      workspaceId,
      propertyIds,
      "campaign.coverage.manage",
    );
    this.assertEditable(current);

    const campaign = await this.prisma.$transaction(async (tx) => {
      if (input.coverage !== undefined) {
        await this.validateCoverage(tx, workspaceId, nextCoverage);
      }
      const updated = await tx.harvestCampaign.updateMany({
        where: {
          workspaceId,
          id: campaignId,
          revision: input.baseRevision,
          lifecycleStatus: "planned",
          archivedAt: null,
        },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.plannedStartDate !== undefined
            ? { plannedStartDate: this.toDate(input.plannedStartDate) }
            : {}),
          revision: { increment: 1 },
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException("Campaign revision or lifecycle is out of date.");
      }

      if (input.coverage !== undefined) {
        await tx.campaignCoverage.deleteMany({
          where: { workspaceId, campaignId },
        });
        await tx.campaignCoverage.createMany({
          data: input.coverage.map(({ propertyId, parcelId }) => ({
            workspaceId,
            campaignId,
            propertyId,
            parcelId,
          })),
        });
      }

      const updatedCampaign = await tx.harvestCampaign.findUnique({
        where: { workspaceId_id: { workspaceId, id: campaignId } },
        include: campaignInclude,
      });
      if (!updatedCampaign) {
        throw new NotFoundException("Campaign not found.");
      }
      return updatedCampaign;
    });
    return this.toResponse(campaign);
  }

  async start(
    workspaceId: string,
    campaignId: string,
    auth: AuthenticatedSessionContext,
    input: P5CampaignStart,
  ) {
    const write = await this.prepareStart(workspaceId, campaignId, auth, input);
    await write(this.prisma);
    return this.toResponse(await this.requireCampaign(workspaceId, campaignId));
  }

  /** Checks permissions and lifecycle, and returns the write. It resolves to the new revision. */
  async prepareStart(
    workspaceId: string,
    campaignId: string,
    auth: AuthenticatedSessionContext,
    input: P5CampaignStart,
  ) {
    const campaign = await this.requireCampaign(workspaceId, campaignId);
    await this.authorizeProperties(
      auth,
      workspaceId,
      this.uniquePropertyIds(campaign.coverage),
      "campaign.lifecycle.manage",
    );
    this.assertLifecycleTransition(campaign, "planned");

    return async (db: Prisma.TransactionClient) => {
      const changed = await db.harvestCampaign.updateMany({
        where: {
          workspaceId,
          id: campaignId,
          revision: input.baseRevision,
          lifecycleStatus: "planned",
          archivedAt: null,
        },
        data: {
          lifecycleStatus: "in_progress",
          actualStartDate: this.toDate(input.actualStartDate),
          revision: { increment: 1 },
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException("Campaign revision or lifecycle is out of date.");
      }
      return input.baseRevision + 1;
    };
  }

  async close(
    workspaceId: string,
    campaignId: string,
    auth: AuthenticatedSessionContext,
    input: P5CampaignClose,
  ) {
    const campaign = await this.requireCampaign(workspaceId, campaignId);
    await this.authorizeProperties(
      auth,
      workspaceId,
      this.uniquePropertyIds(campaign.coverage),
      "campaign.lifecycle.manage",
    );
    this.assertLifecycleTransition(campaign, "in_progress");
    if (
      campaign.actualStartDate === null ||
      input.actualEndDate < this.toDateString(campaign.actualStartDate)
    ) {
      throw new BadRequestException("Campaign end date cannot precede its start date.");
    }

    const changed = await this.prisma.harvestCampaign.updateMany({
      where: {
        workspaceId,
        id: campaignId,
        revision: input.baseRevision,
        lifecycleStatus: "in_progress",
        archivedAt: null,
      },
      data: {
        lifecycleStatus: "closed",
        actualEndDate: this.toDate(input.actualEndDate),
        revision: { increment: 1 },
      },
    });
    if (changed.count !== 1) {
      throw new ConflictException("Campaign revision or lifecycle is out of date.");
    }
    return this.toResponse(await this.requireCampaign(workspaceId, campaignId));
  }

  private async requireCampaign(
    workspaceId: string,
    campaignId: string,
  ): Promise<CampaignWithCoverage> {
    const campaign = await this.prisma.harvestCampaign.findUnique({
      where: { workspaceId_id: { workspaceId, id: campaignId } },
      include: campaignInclude,
    });
    if (!campaign) {
      throw new NotFoundException("Campaign not found.");
    }
    return campaign;
  }

  private assertEditable(campaign: CampaignWithCoverage) {
    if (campaign.archivedAt !== null || campaign.lifecycleStatus !== "planned") {
      throw new ConflictException("Only planned campaigns can be edited.");
    }
  }

  private assertLifecycleTransition(
    campaign: CampaignWithCoverage,
    expectedStatus: "planned" | "in_progress",
  ) {
    if (
      campaign.archivedAt !== null ||
      campaign.lifecycleStatus !== expectedStatus
    ) {
      throw new ConflictException(
        `Campaign must be '${expectedStatus}' for this lifecycle action.`,
      );
    }
  }

  private async authorizeProperties(
    auth: AuthenticatedSessionContext,
    workspaceId: string,
    propertyIds: string[],
    operationCode:
      | "campaign.create"
      | "campaign.coverage.manage"
      | "campaign.lifecycle.manage",
  ) {
    if (propertyIds.length === 0) {
      throw new ConflictException("Campaign coverage is required.");
    }
    for (const propertyId of propertyIds) {
      await this.workspaceService.assertWorkspaceAccess(auth, workspaceId, {
        operationCode,
        propertyId,
      });
    }
  }

  private uniquePropertyIds(
    coverage: ReadonlyArray<{ propertyId: string }>,
  ): string[] {
    return [...new Set(coverage.map(({ propertyId }) => propertyId))];
  }

  private async validateCoverage(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    coverage: ReadonlyArray<{ propertyId: string; parcelId: string | null }>,
  ) {
    const propertyIds = this.uniquePropertyIds(coverage);
    const properties = await tx.property.findMany({
      where: {
        workspaceId,
        id: { in: propertyIds },
        archivedAt: null,
      },
      select: { id: true },
    });
    if (properties.length !== propertyIds.length) {
      throw new BadRequestException(
        "Campaign coverage contains a missing or archived property.",
      );
    }

    const requestedParcels = coverage.filter(
      (item): item is { propertyId: string; parcelId: string } =>
        item.parcelId !== null,
    );
    if (requestedParcels.length === 0) {
      return;
    }
    const parcelIds = [...new Set(requestedParcels.map(({ parcelId }) => parcelId))];
    const parcels = await tx.parcel.findMany({
      where: {
        workspaceId,
        id: { in: parcelIds },
        archivedAt: null,
      },
      select: { id: true, propertyId: true },
    });
    const parcelPropertyIds = new Map(
      parcels.map(({ id, propertyId }) => [id, propertyId]),
    );
    if (
      parcelIds.some((parcelId) => !parcelPropertyIds.has(parcelId)) ||
      requestedParcels.some(
        ({ propertyId, parcelId }) => parcelPropertyIds.get(parcelId) !== propertyId,
      )
    ) {
      throw new BadRequestException(
        "Campaign coverage contains a missing, archived, or mismatched parcel.",
      );
    }
  }

  private toResponse(
    campaign: CampaignWithCoverage,
    visiblePropertyIds?: readonly string[],
  ) {
    const visible = visiblePropertyIds
      ? new Set(visiblePropertyIds)
      : undefined;
    return CampaignResponseDto.schema.parse({
      ...campaign,
      plannedStartDate: this.toDateString(campaign.plannedStartDate),
      actualStartDate: campaign.actualStartDate
        ? this.toDateString(campaign.actualStartDate)
        : null,
      actualEndDate: campaign.actualEndDate
        ? this.toDateString(campaign.actualEndDate)
        : null,
      archivedAt: campaign.archivedAt?.toISOString() ?? null,
      createdAt: campaign.createdAt.toISOString(),
      updatedAt: campaign.updatedAt.toISOString(),
      coverage: campaign.coverage
        .filter(({ propertyId }) => !visible || visible.has(propertyId))
        .map(({ propertyId, parcelId }) => ({ propertyId, parcelId })),
    });
  }

  private toDate(value: string) {
    return new Date(`${value}T00:00:00.000Z`);
  }

  private toDateString(value: Date) {
    return value.toISOString().slice(0, 10);
  }
}
