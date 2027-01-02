import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import type { SyncChangeFeedEntry, SyncPullQuery, SyncPullResponse } from "@app/shared";
import type { SyncChangeFeed } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { CampaignService } from "../campaign/campaign.service";
import { PlanningService } from "../planning/planning.service";
import { WorkerService } from "../worker/worker.service";
import { WorkspaceService } from "../workspace/workspace.service";

const SYNCED_TYPES = ["worker", "harvest_campaign", "work_plan"] as const;

@Injectable()
export class SyncPullService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WorkspaceService) private readonly workspaces: WorkspaceService,
    @Inject(WorkerService) private readonly workers: WorkerService,
    @Inject(CampaignService) private readonly campaigns: CampaignService,
    @Inject(PlanningService) private readonly plans: PlanningService,
  ) {}

  /**
   * `sinceCursor` is what the device has already applied. It asks again with `nextCursor`
   * until the two are equal.
   */
  async pull(
    workspaceId: string,
    auth: AuthenticatedSessionContext,
    query: SyncPullQuery,
  ): Promise<SyncPullResponse> {
    const access = await this.workspaces.assertWorkspaceAccess(auth, workspaceId);
    const since = BigInt(query.sinceCursor);

    const [state, newest] = await Promise.all([
      this.prisma.syncFeedRetentionState.findUnique({ where: { id: 1 } }),
      this.prisma.syncChangeFeed.findFirst({ where: { workspaceId }, orderBy: { cursorSeq: "desc" } }),
    ]);
    const floor = state?.minRetainedCursorSeq ?? 0n;
    const latest = newest && newest.cursorSeq > floor ? newest.cursorSeq : floor;
    const response = { serverTime: new Date().toISOString(), payloadVersion: query.payloadVersion };

    // Markers the device never saw may be gone (or the database was reset): it must reload everything.
    // A first pull (cursor 0) also reloads once markers have started to expire.
    if (since < floor || since > latest) {
      return { ...response, nextCursor: latest.toString(), requiresFullRefresh: true, changes: [] };
    }

    const markers = await this.prisma.syncChangeFeed.findMany({
      where: { workspaceId, cursorSeq: { gt: since } },
      orderBy: { cursorSeq: "asc" },
      take: query.limit,
    });
    const changes = await this.toEntries(auth, workspaceId, markers);
    await this.rememberCursor(workspaceId, access.membershipId, query.deviceId, since);

    return {
      ...response,
      nextCursor: (markers.at(-1)?.cursorSeq ?? since).toString(),
      requiresFullRefresh: false,
      changes,
    };
  }

  private async toEntries(
    auth: AuthenticatedSessionContext,
    workspaceId: string,
    markers: SyncChangeFeed[],
  ): Promise<SyncChangeFeedEntry[]> {
    // Only the last marker of each record matters.
    const latest = new Map(markers.map((m) => [`${m.entityType}:${m.entityId}`, m]));
    const types = new Set([...latest.values()].map((m) => m.entityType));
    const snapshots = new Map<string, Record<string, unknown> & { revision: number }>();

    for (const type of SYNCED_TYPES) {
      if (!types.has(type)) continue;
      for (const record of await this.visibleRecords(type, workspaceId, auth)) {
        snapshots.set(`${type}:${record.id}`, record);
      }
    }

    return [...latest.entries()]
      .sort(([, a], [, b]) => (a.cursorSeq < b.cursorSeq ? -1 : 1))
      .flatMap(([key, marker]) => {
        const entityType = SYNCED_TYPES.find((type) => type === marker.entityType);
        const snapshot = snapshots.get(key) ?? null;
        // A deletion carries only the id. An upsert is sent only if the caller may see the record.
        if (!entityType || (marker.changeKind === "upsert" && !snapshot)) return [];
        return [
          {
            cursorSeq: marker.cursorSeq.toString(),
            entityType,
            entityId: marker.entityId,
            changeKind: marker.changeKind,
            entityRevision: snapshot?.revision ?? marker.entityRevision,
            propertyId: marker.propertyId,
            occurredAt: marker.occurredAt.toISOString(),
            snapshot: marker.changeKind === "delete" ? null : snapshot,
          },
        ];
      });
  }

  /** Uses each module's own list, so that a pull never shows more than the normal screens. */
  private async visibleRecords(
    type: (typeof SYNCED_TYPES)[number],
    workspaceId: string,
    auth: AuthenticatedSessionContext,
  ) {
    try {
      if (type === "worker") return await this.workers.list(workspaceId, auth);
      if (type === "harvest_campaign") return await this.campaigns.list(workspaceId, auth);
      return await this.plans.list(workspaceId, auth, {});
    } catch (error) {
      if (error instanceof ForbiddenException) return [];
      throw error;
    }
  }

  /** Durable record of how far this device has got. It never moves backwards. */
  private async rememberCursor(workspaceId: string, membershipId: string, deviceId: string, since: bigint) {
    const stored = await this.prisma.syncClientCursor.findUnique({
      where: { workspaceId_membershipId_deviceId: { workspaceId, membershipId, deviceId } },
    });
    if (stored && stored.lastCursorSeq >= since) return;
    await this.prisma.$queryRaw`SELECT advance_sync_client_cursor(${workspaceId}::uuid, ${membershipId}::uuid, ${deviceId}, ${since}::bigint)`;
  }
}
