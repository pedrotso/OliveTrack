import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  type P5WorkPlan,
  type P5WorkPlanQuery,
  type P5WorkPlanSave,
} from "@app/shared";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { WorkspaceService } from "../workspace/workspace.service";
import type { WorkspaceAccessContext } from "../workspace/workspace.types";

const planInclude = {
  assignments: {
    orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }],
    include: {
      periods: {
        orderBy: [{ plannedStart: "asc" as const }, { id: "asc" as const }],
      },
      breaks: {
        orderBy: [{ breakStart: "asc" as const }, { id: "asc" as const }],
      },
    },
  },
} satisfies Prisma.WorkPlanInclude;

type PlanWithAssignments = Prisma.WorkPlanGetPayload<{
  include: typeof planInclude;
}>;

type AssignmentInput = P5WorkPlanSave["assignments"][number];

@Injectable()
export class PlanningService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WorkspaceService) private readonly workspaceService: WorkspaceService,
  ) {}

  async list(
    workspaceId: string,
    auth: AuthenticatedSessionContext,
    query: P5WorkPlanQuery,
  ): Promise<P5WorkPlan[]> {
    const scope = await this.workspaceService.resolveAuthorisedPropertyIds(
      auth,
      workspaceId,
      "work_plan.consult",
    );
    const rows = await this.prisma.workPlan.findMany({
      where: {
        workspaceId,
        ...(query.campaignId ? { campaignId: query.campaignId } : {}),
        ...(query.from || query.to
          ? {
              workDate: {
                ...(query.from ? { gte: this.toDate(query.from) } : {}),
                ...(query.to ? { lte: this.toDate(query.to) } : {}),
              },
            }
          : {}),
        ...(!scope.allProperties
          ? { assignments: { some: { propertyId: { in: scope.propertyIds } } } }
          : {}),
      },
      include: planInclude,
      orderBy: [{ workDate: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => this.toResponse(row, scope));
  }

  async get(
    workspaceId: string,
    planId: string,
    auth: AuthenticatedSessionContext,
  ): Promise<P5WorkPlan> {
    const scope = await this.workspaceService.resolveAuthorisedPropertyIds(
      auth,
      workspaceId,
      "work_plan.consult",
    );
    const row = await this.prisma.workPlan.findFirst({
      where: {
        workspaceId,
        id: planId,
        ...(!scope.allProperties
          ? { assignments: { some: { propertyId: { in: scope.propertyIds } } } }
          : {}),
      },
      include: planInclude,
    });
    if (!row) throw new NotFoundException("Work plan not found.");
    return this.toResponse(row, scope);
  }

  async saveForDay(
    workspaceId: string,
    campaignId: string,
    workDate: string,
    auth: AuthenticatedSessionContext,
    input: P5WorkPlanSave,
  ): Promise<P5WorkPlan> {
    const { write, scope } = await this.prepareSave(workspaceId, campaignId, workDate, auth, input);
    let saved: PlanWithAssignments;
    try {
      saved = await this.prisma.$transaction(write);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException("A plan already exists for this campaign and date.");
      }
      throw error;
    }
    return this.toResponse(saved, scope);
  }

  /** Validates a save and returns the write. `newId` is the identity chosen by an offline device. */
  async prepareSave(
    workspaceId: string,
    campaignId: string,
    workDate: string,
    auth: AuthenticatedSessionContext,
    input: P5WorkPlanSave,
    newId?: string,
  ) {
    const campaign = await this.prisma.harvestCampaign.findFirst({
      where: { workspaceId, id: campaignId, archivedAt: null },
      include: {
        coverage: { select: { propertyId: true, parcelId: true } },
      },
    });
    if (!campaign) throw new NotFoundException("Campaign not found.");
    if (campaign.lifecycleStatus === "closed") {
      throw new ConflictException("Plans cannot be changed for a closed campaign.");
    }

    const existing = await this.prisma.workPlan.findUnique({
      where: {
        workspaceId_campaignId_workDate: {
          workspaceId,
          campaignId,
          workDate: this.toDate(workDate),
        },
      },
      include: planInclude,
    });
    if (input.baseRevision === null && existing) {
      throw new ConflictException("A plan already exists for this campaign and date.");
    }
    if (input.baseRevision !== null && !existing) {
      throw new NotFoundException("Work plan not found.");
    }
    if (existing && input.baseRevision !== existing.revision) {
      throw new ConflictException("Work plan revision is out of date.");
    }

    const operationCode = existing ? "work_plan.edit" : "work_plan.create";
    const access = await this.authorizeProperties(
      auth,
      workspaceId,
      [...new Set(input.assignments.map((assignment) => assignment.propertyId))],
      operationCode,
    );
    const scope = await this.workspaceService.resolveAuthorisedPropertyIds(
      auth,
      workspaceId,
      operationCode,
    );

    await this.validateAssignmentReferences(
      workspaceId,
      campaign,
      workDate,
      input.assignments,
      access,
    );
    await this.validateNoOverlappingPeriods(
      workspaceId,
      existing?.id,
      input.assignments,
    );

    const write = async (tx: Prisma.TransactionClient): Promise<PlanWithAssignments> => {
        const currentCampaign = await tx.harvestCampaign.findFirst({
          where: { workspaceId, id: campaignId, archivedAt: null },
          select: { lifecycleStatus: true },
        });
        if (!currentCampaign) throw new NotFoundException("Campaign not found.");
        if (currentCampaign.lifecycleStatus === "closed") {
          throw new ConflictException("Plans cannot be changed for a closed campaign.");
        }
        let planId: string;
        if (!existing) {
          const created = await tx.workPlan.create({
            data: {
              ...(newId ? { id: newId } : {}),
              workspaceId,
              createdByUserId: auth.user.id,
              campaignId,
              workDate: this.toDate(workDate),
            },
            select: { id: true },
          });
          planId = created.id;
        } else {
          const changed = await tx.workPlan.updateMany({
            where: {
              workspaceId,
              id: existing.id,
              revision: input.baseRevision!,
            },
            data: { revision: { increment: 1 } },
          });
          if (changed.count !== 1) {
            throw new ConflictException("Work plan revision is out of date.");
          }
          planId = existing.id;
        }

        await this.replaceAssignments(
          tx,
          workspaceId,
          planId,
          auth.user.id,
          existing?.assignments ?? [],
          input.assignments,
          scope,
        );

        const result = await tx.workPlan.findUnique({
          where: { workspaceId_id: { workspaceId, id: planId } },
          include: planInclude,
        });
        if (!result) throw new NotFoundException("Work plan not found.");
        return result;
    };
    return { write, scope, existingId: existing?.id ?? null };
  }

  private async authorizeProperties(
    auth: AuthenticatedSessionContext,
    workspaceId: string,
    propertyIds: string[],
    operationCode: "work_plan.create" | "work_plan.edit",
  ): Promise<WorkspaceAccessContext> {
    const access = await this.workspaceService.assertWorkspaceAccess(
      auth,
      workspaceId,
    );
    if (access.workspaceRole === "manager") {
      if (propertyIds.length === 0) {
        throw new ForbiddenException("A property scope is required for planning.");
      }
      for (const propertyId of propertyIds) {
        await this.workspaceService.assertWorkspaceAccess(auth, workspaceId, {
          operationCode,
          propertyId,
        });
      }
    }
    return access;
  }

  private async validateAssignmentReferences(
    workspaceId: string,
    campaign: {
      id: string;
      workspaceId: string;
      lifecycleStatus: string;
      coverage: Array<{ propertyId: string; parcelId: string | null }>;
    },
    workDate: string,
    assignments: AssignmentInput[],
    access: WorkspaceAccessContext,
  ) {
    const propertyIds = [...new Set(assignments.map((item) => item.propertyId))];
    const workerIds = [...new Set(assignments.map((item) => item.workerId))];
    const parcelIds = [
      ...new Set(
        assignments.flatMap((item) => (item.parcelId === null ? [] : [item.parcelId])),
      ),
    ];

    const [properties, workers, parcels, availability] = await Promise.all([
      this.prisma.property.findMany({
        where: { workspaceId, id: { in: propertyIds }, archivedAt: null },
        select: { id: true },
      }),
      this.prisma.worker.findMany({
        where: { workspaceId, id: { in: workerIds }, archivedAt: null },
        select: { id: true },
      }),
      parcelIds.length
        ? this.prisma.parcel.findMany({
            where: {
              workspaceId,
              id: { in: parcelIds },
              propertyId: { in: propertyIds },
              archivedAt: null,
            },
            select: { id: true, propertyId: true },
          })
        : Promise.resolve([]),
      access.workspaceRole === "manager"
        ? this.prisma.workerAvailability.findMany({
            where: {
              workspaceId,
              membershipId: access.membershipId,
              workerId: { in: workerIds },
            },
            select: { workerId: true },
          })
        : Promise.resolve([]),
    ]);

    if (properties.length !== propertyIds.length) {
      throw new BadRequestException(
        "Every planned work area must reference an active property in this workspace.",
      );
    }
    if (workers.length !== workerIds.length) {
      throw new BadRequestException(
        "Every planned worker must be active and belong to this workspace.",
      );
    }
    if (access.workspaceRole === "manager" && availability.length !== workerIds.length) {
      throw new ForbiddenException(
        "One or more workers are not available to this workspace membership.",
      );
    }

    const parcelById = new Map(parcels.map((parcel) => [parcel.id, parcel.propertyId]));
    for (const assignment of assignments) {
      if (
        assignment.parcelId !== null &&
        parcelById.get(assignment.parcelId) !== assignment.propertyId
      ) {
        throw new BadRequestException(
          "Every planned parcel must be active and belong to the selected property.",
        );
      }
      const covered = campaign.coverage.some(
        (coverage) =>
          coverage.propertyId === assignment.propertyId &&
          (coverage.parcelId === null || coverage.parcelId === assignment.parcelId),
      );
      if (!covered) {
        throw new BadRequestException(
          "Every planned work area must be covered by the campaign.",
        );
      }
      for (const period of assignment.periods) {
        this.assertDateTimeInPlanDay(period.plannedStart, period.captureTimezone, workDate);
        this.assertDateTimeWithinPlanWindow(
          period.plannedEnd,
          period.captureTimezone,
          workDate,
        );
      }
      for (const pause of assignment.breaks) {
        this.assertDateTimeWithinPlanWindow(
          pause.breakStart,
          pause.captureTimezone,
          workDate,
        );
        this.assertDateTimeWithinPlanWindow(
          pause.breakEnd,
          pause.captureTimezone,
          workDate,
        );
        const withinPeriod = assignment.periods.some(
          (period) =>
            Date.parse(pause.breakStart) >= Date.parse(period.plannedStart) &&
            Date.parse(pause.breakEnd) <= Date.parse(period.plannedEnd),
        );
        if (!withinPeriod) {
          throw new BadRequestException(
            "Every planned break must fall inside one of the worker's planned periods.",
          );
        }
      }
    }
  }

  private async validateNoOverlappingPeriods(
    workspaceId: string,
    currentPlanId: string | undefined,
    assignments: AssignmentInput[],
  ) {
    const incoming = assignments.flatMap((assignment) =>
      assignment.periods.map((period) => ({
        workerId: assignment.workerId,
        start: Date.parse(period.plannedStart),
        end: Date.parse(period.plannedEnd),
      })),
    );
    for (let left = 0; left < incoming.length; left += 1) {
      for (let right = left + 1; right < incoming.length; right += 1) {
        if (
          incoming[left].workerId === incoming[right].workerId &&
          incoming[left].start < incoming[right].end &&
          incoming[right].start < incoming[left].end
        ) {
          throw new BadRequestException("A worker cannot have overlapping planned periods.");
        }
      }
    }
    if (incoming.length === 0) return;

    const workerIds = [...new Set(incoming.map((period) => period.workerId))];
    const start = new Date(Math.min(...incoming.map((period) => period.start)));
    const end = new Date(Math.max(...incoming.map((period) => period.end)));
    const otherPlans = await this.prisma.workPlan.findMany({
      where: {
        workspaceId,
        ...(currentPlanId ? { id: { not: currentPlanId } } : {}),
        assignments: {
          some: {
            workerId: { in: workerIds },
            periods: { some: { plannedStart: { lt: end }, plannedEnd: { gt: start } } },
          },
        },
      },
      include: {
        assignments: {
          where: { workerId: { in: workerIds } },
          include: {
            periods: {
              where: { plannedStart: { lt: end }, plannedEnd: { gt: start } },
            },
          },
        },
      },
    });
    for (const plan of otherPlans) {
      for (const assignment of plan.assignments) {
        for (const persisted of assignment.periods) {
          const overlaps = incoming.some(
            (period) =>
              period.workerId === assignment.workerId &&
              period.start < persisted.plannedEnd.getTime() &&
              period.end > persisted.plannedStart.getTime(),
          );
          if (overlaps) {
            throw new ConflictException(
              "A worker already has another planned period in this time range.",
            );
          }
        }
      }
    }
  }

  private async replaceAssignments(
    tx: Prisma.TransactionClient,
    workspaceId: string,
    planId: string,
    userId: string,
    existing: PlanWithAssignments["assignments"],
    incoming: AssignmentInput[],
    scope: { allProperties: boolean; propertyIds: string[] },
  ) {
    const identity = (item: {
      workerId: string;
      propertyId: string;
      parcelId: string | null;
    }) => `${item.workerId}:${item.propertyId}:${item.parcelId ?? "all"}`;
    const wanted = new Map(incoming.map((item) => [identity(item), item]));
    const currentByIdentity = new Map(existing.map((item) => [identity(item), item]));
    const removed = existing.filter(
      (item) =>
        !wanted.has(identity(item)) &&
        (scope.allProperties || scope.propertyIds.includes(item.propertyId)),
    );
    if (removed.length > 0) {
      const linkedActualWork = await tx.actualWorkAssignment.count({
        where: {
          workspaceId,
          sourceAssignmentId: { in: removed.map((item) => item.id) },
        },
      });
      if (linkedActualWork > 0) {
        throw new ConflictException(
          "A planned assignment already has actual work and cannot be removed from the plan.",
        );
      }
      const removedIds = removed.map((item) => item.id);
      await tx.plannedBreak.deleteMany({
        where: { workspaceId, assignmentId: { in: removedIds } },
      });
      await tx.plannedWorkPeriod.deleteMany({
        where: { workspaceId, assignmentId: { in: removedIds } },
      });
      await tx.plannedAssignment.deleteMany({
        where: { workspaceId, id: { in: removedIds } },
      });
    }

    for (const [key, assignment] of wanted) {
      const current = currentByIdentity.get(key);
      const saved = current
        ? await tx.plannedAssignment.update({
            where: { workspaceId_id: { workspaceId, id: current.id } },
            data: { revision: { increment: 1 } },
            select: { id: true },
          })
        : await tx.plannedAssignment.create({
            data: {
              workspaceId,
              createdByUserId: userId,
              planId,
              workerId: assignment.workerId,
              propertyId: assignment.propertyId,
              parcelId: assignment.parcelId,
            },
            select: { id: true },
          });

      if (current) {
        await tx.plannedBreak.deleteMany({
          where: { workspaceId, assignmentId: saved.id },
        });
        await tx.plannedWorkPeriod.deleteMany({
          where: { workspaceId, assignmentId: saved.id },
        });
      }
      if (assignment.periods.length > 0) {
        await tx.plannedWorkPeriod.createMany({
          data: assignment.periods.map((period) => ({
            workspaceId,
            createdByUserId: userId,
            assignmentId: saved.id,
            workerId: assignment.workerId,
            plannedStart: new Date(period.plannedStart),
            plannedEnd: new Date(period.plannedEnd),
            captureTimezone: period.captureTimezone,
            taskCode: period.taskCode,
          })),
        });
      }
      if (assignment.breaks.length > 0) {
        await tx.plannedBreak.createMany({
          data: assignment.breaks.map((pause) => ({
            workspaceId,
            createdByUserId: userId,
            assignmentId: saved.id,
            workerId: assignment.workerId,
            breakStart: new Date(pause.breakStart),
            breakEnd: new Date(pause.breakEnd),
            captureTimezone: pause.captureTimezone,
            countsAsWork: pause.countsAsWork,
          })),
        });
      }
    }
  }

  private assertDateTimeInPlanDay(value: string, timeZone: string, workDate: string) {
    this.assertTimezone(timeZone);
    if (this.localDate(value, timeZone) !== workDate) {
      throw new BadRequestException("A planned period must start on its plan's work date.");
    }
  }

  private assertDateTimeWithinPlanWindow(value: string, timeZone: string, workDate: string) {
    this.assertTimezone(timeZone);
    const localDate = this.localDate(value, timeZone);
    const nextDate = this.addDate(workDate, 1);
    if (localDate !== workDate && localDate !== nextDate) {
      throw new BadRequestException(
        "Planned periods and breaks may only end on the work date or the following date.",
      );
    }
  }

  private assertTimezone(timeZone: string) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    } catch {
      throw new BadRequestException("Capture timezone must be a valid IANA timezone.");
    }
  }

  private localDate(value: string, timeZone: string) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date(value));
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  }

  private addDate(date: string, days: number) {
    const value = new Date(`${date}T00:00:00.000Z`);
    value.setUTCDate(value.getUTCDate() + days);
    return value.toISOString().slice(0, 10);
  }

  private toDate(date: string) {
    return new Date(`${date}T00:00:00.000Z`);
  }

  private toResponse(
    plan: PlanWithAssignments,
    scope?: { allProperties: boolean; propertyIds: string[] },
  ): P5WorkPlan {
    return {
      id: plan.id,
      workspaceId: plan.workspaceId,
      campaignId: plan.campaignId,
      workDate: plan.workDate.toISOString().slice(0, 10),
      revision: plan.revision,
      createdAt: plan.createdAt.toISOString(),
      updatedAt: plan.updatedAt.toISOString(),
      assignments: plan.assignments
        .filter(
          (assignment) =>
            !scope ||
            scope.allProperties ||
            scope.propertyIds.includes(assignment.propertyId),
        )
        .map((assignment) => ({
          id: assignment.id,
          workspaceId: assignment.workspaceId,
          planId: assignment.planId,
          workerId: assignment.workerId,
          propertyId: assignment.propertyId,
          parcelId: assignment.parcelId,
          revision: assignment.revision,
          createdAt: assignment.createdAt.toISOString(),
          updatedAt: assignment.updatedAt.toISOString(),
          periods: assignment.periods.map((period) => ({
            id: period.id,
            workspaceId: period.workspaceId,
            assignmentId: period.assignmentId,
            workerId: period.workerId,
            plannedStart: period.plannedStart.toISOString(),
            plannedEnd: period.plannedEnd.toISOString(),
            captureTimezone: period.captureTimezone,
            taskCode: period.taskCode as P5WorkPlan["assignments"][number]["periods"][number]["taskCode"],
            revision: period.revision,
            createdAt: period.createdAt.toISOString(),
            updatedAt: period.updatedAt.toISOString(),
          })),
          breaks: assignment.breaks.map((pause) => ({
            id: pause.id,
            workspaceId: pause.workspaceId,
            assignmentId: pause.assignmentId,
            workerId: pause.workerId,
            breakStart: pause.breakStart.toISOString(),
            breakEnd: pause.breakEnd.toISOString(),
            captureTimezone: pause.captureTimezone,
            countsAsWork: pause.countsAsWork,
            revision: pause.revision,
            createdAt: pause.createdAt.toISOString(),
            updatedAt: pause.updatedAt.toISOString(),
          })),
        })),
    };
  }
}
