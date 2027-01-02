import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import type { SyncChangeFeedEntry, SyncPullQuery, SyncPullResponse } from "@app/shared";
import type { SyncChangeFeed } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { WorkerService } from "../worker/worker.service";
import { WorkspaceService } from "../workspace/workspace.service";

@Injectable()
export class SyncPullService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WorkspaceService) private readonly workspaces: WorkspaceService,
    @Inject(WorkerService) private readonly workers: WorkerService,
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
    // Only the last marker of each record matters. Only workers are sent for now.
    const latest = new Map(
      markers.filter((m) => m.entityType === "worker").map((m) => [m.entityId, m]),
    );
    if (latest.size === 0) return [];

    const access = await this.workers
      .authorizeConsult(auth, workspaceId)
      .catch((error: unknown) => {
        if (error instanceof ForbiddenException) return null;
        throw error;
      });
    if (!access) return [];

    const visible = await this.workers.findSnapshots(access, [...latest.keys()]);
    const snapshots = new Map(visible.map((worker) => [worker.id, worker]));

    return [...latest.values()]
      .sort((a, b) => (a.cursorSeq < b.cursorSeq ? -1 : 1))
      .flatMap((marker) => {
        const snapshot = snapshots.get(marker.entityId) ?? null;
        // A deletion carries no data, only the id. An upsert is sent only if the caller may see it.
        if (marker.changeKind === "upsert" && !snapshot) return [];
        return [
          {
            cursorSeq: marker.cursorSeq.toString(),
            entityType: "worker" as const,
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

  /** Durable record of how far this device has got. It never moves backwards. */
  private async rememberCursor(workspaceId: string, membershipId: string, deviceId: string, since: bigint) {
    const stored = await this.prisma.syncClientCursor.findUnique({
      where: { workspaceId_membershipId_deviceId: { workspaceId, membershipId, deviceId } },
    });
    if (stored && stored.lastCursorSeq >= since) return;
    await this.prisma.$queryRaw`SELECT advance_sync_client_cursor(${workspaceId}::uuid, ${membershipId}::uuid, ${deviceId}, ${since}::bigint)`;
  }
}
