import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import type { OperationCode } from "../modules/auth/auth.permissions";
import type { WorkspaceAccessContext } from "../modules/workspace/workspace.types";
import { PrismaService } from "../prisma/prisma.service";

/** Operations whose work includes sending a file: evidence follows its entry permission (FR-007 c). */
const UPLOAD_OPERATIONS: OperationCode[] = [
  "weighing.record",
  "weighing.correct",
  "yield_analysis.record",
  "yield_analysis.correct",
  "financial.entry",
  "financial.correct",
  "document.upload",
];

const deliveryProperties = {
  select: { delivery: { select: { batches: { select: { propertyId: true } } } } },
} as const;

/**
 * Decides who can send and open files, after AccessPolicyGuard has confirmed an active membership.
 * Owners have full access to their workspace; managers depend on their grants.
 */
@Injectable()
export class FileAccessService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /**
   * A manager needs one upload operation on any property. The property is checked again by the
   * feature that links the file, because an unlinked file does not belong to a property yet.
   */
  async assertCanUpload(access: WorkspaceAccessContext): Promise<void> {
    if (access.workspaceRole === "owner") return;
    const grant = await this.prisma.accessGrant.findFirst({
      where: {
        workspaceId: access.workspaceId,
        membershipId: access.membershipId,
        operationCode: { in: UPLOAD_OPERATIONS },
      },
      select: { id: true },
    });
    if (!grant) throw new ForbiddenException("Missing permission to upload files.");
  }

  /**
   * Managers can open:
   * - a file they sent that is not linked to any record yet;
   * - evidence of a ticket, analysis or valuation, with `source_attachment.consult` on every
   *   property of that delivery (Section 2.4: mixed-property files need authority over all).
   *
   * Worker documents, templates, signatures and signed PDFs are refused here. Their permission
   * depends on the document category and the worker, which the document routes (P5.3) will check
   * before calling FileRetrievalService.
   */
  async canRead(access: WorkspaceAccessContext, userId: string, fileId: string): Promise<boolean> {
    if (access.workspaceRole === "owner") return true;

    const { workspaceId, membershipId } = access;
    const file = await this.prisma.storedFile.findUnique({
      where: { workspaceId_id: { workspaceId, id: fileId } },
      select: {
        createdByUserId: true,
        _count: {
          select: {
            documentVersions: true,
            workerSignatures: true,
            documentTemplates: true,
            documentRenditions: true,
          },
        },
        sourceAttachments: {
          select: {
            ticket: deliveryProperties,
            analysis: deliveryProperties,
            valuation: { select: { ticket: deliveryProperties } },
          },
        },
      },
    });
    if (!file) return false;
    if (Object.values(file._count).some((links) => links > 0)) return false;
    if (file.sourceAttachments.length === 0) return file.createdByUserId === userId;

    const propertyIds = new Set<string>();
    for (const { ticket, analysis, valuation } of file.sourceAttachments) {
      const target = ticket ?? analysis ?? valuation?.ticket;
      if (!target || target.delivery.batches.length === 0) return false;
      for (const { propertyId } of target.delivery.batches) propertyIds.add(propertyId);
    }
    const granted = await this.prisma.accessGrant.count({
      where: {
        workspaceId,
        membershipId,
        operationCode: "source_attachment.consult" satisfies OperationCode,
        propertyId: { in: [...propertyIds] },
      },
    });
    return granted === propertyIds.size;
  }
}
