import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { Prisma, type Parcel, type Property } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import type { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import type { WorkspaceService } from "../workspace/workspace.service";
import { PropertyService } from "./property.service";

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111";
const PROPERTY_ID = "22222222-2222-4222-8222-222222222222";
const PARCEL_ID = "33333333-3333-4333-8333-333333333333";
const USER_ID = "44444444-4444-4444-8444-444444444444";

function createAuth(): AuthenticatedSessionContext {
  const now = new Date("2026-12-29T10:00:00.000Z");
  return {
    session: {
      id: "55555555-5555-4555-8555-555555555555",
      deviceLabel: null,
      lastValidatedAt: now,
      offlineExpiresAt: now,
      expiresAt: now,
    },
    user: {
      id: USER_ID,
      name: "Test User",
      normalisedEmail: "user@example.test",
      emailVerifiedAt: now,
      accountStatus: "active",
      systemRole: "standard",
    },
  };
}

function property(overrides: Partial<Property> = {}): Property {
  const now = new Date("2026-12-29T10:00:00.000Z");
  return {
    id: PROPERTY_ID,
    workspaceId: WORKSPACE_ID,
    createdByUserId: USER_ID,
    name: "Finca Norte",
    textualLocation: "Jaen",
    declaredAreaHa: new Prisma.Decimal("4.25"),
    oliveVarieties: ["Picual"],
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    ...overrides,
  };
}

function parcel(overrides: Partial<Parcel> = {}): Parcel {
  const now = new Date("2026-12-29T10:00:00.000Z");
  return {
    id: PARCEL_ID,
    workspaceId: WORKSPACE_ID,
    createdByUserId: USER_ID,
    propertyId: PROPERTY_ID,
    name: "Parcela A",
    declaredAreaHa: new Prisma.Decimal("1.50"),
    oliveVarieties: ["Picual"],
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    revision: 1,
    ...overrides,
  };
}

function createService({
  role = "manager",
  propertyRows = [property()],
  propertyById = property(),
  parcelRows = [parcel()],
  findFirst = vi.fn().mockResolvedValue(parcel()),
  propertyCreate = vi.fn().mockResolvedValue(property()),
  parcelCreate = vi.fn().mockResolvedValue(parcel()),
  propertyUpdateMany = vi.fn().mockResolvedValue({ count: 1 }),
  parcelUpdateMany = vi.fn().mockResolvedValue({ count: 1 }),
  assertWorkspaceAccess = vi.fn().mockResolvedValue(undefined),
}: {
  role?: "owner" | "manager";
  propertyRows?: Property[];
  propertyById?: Property | null;
  parcelRows?: Parcel[];
  findFirst?: ReturnType<typeof vi.fn>;
  propertyCreate?: ReturnType<typeof vi.fn>;
  parcelCreate?: ReturnType<typeof vi.fn>;
  propertyUpdateMany?: ReturnType<typeof vi.fn>;
  parcelUpdateMany?: ReturnType<typeof vi.fn>;
  assertWorkspaceAccess?: ReturnType<typeof vi.fn>;
} = {}) {
  const propertyFindMany = vi.fn().mockResolvedValue(propertyRows);
  const propertyFindUnique = vi.fn().mockResolvedValue(propertyById);
  const parcelFindMany = vi.fn().mockResolvedValue(parcelRows);
  const parcelFindFirst = findFirst;
  const prisma = {
    property: {
      findMany: propertyFindMany,
      findUnique: propertyFindUnique,
      create: propertyCreate,
      updateMany: propertyUpdateMany,
    },
    parcel: {
      findMany: parcelFindMany,
      findFirst: parcelFindFirst,
      create: parcelCreate,
      updateMany: parcelUpdateMany,
    },
  } as unknown as PrismaService;
  const workspaceService = {
    resolveAuthorisedPropertyIds: vi.fn().mockResolvedValue({
      allProperties: role === "owner",
      propertyIds: role === "owner" ? [] : [PROPERTY_ID],
    }),
    assertWorkspaceAccess,
  } as unknown as WorkspaceService;

  return {
    service: new PropertyService(prisma, workspaceService),
    prisma,
    workspaceService,
    propertyFindMany,
    propertyFindUnique,
    parcelFindMany,
    parcelFindFirst,
    propertyCreate,
    parcelCreate,
    propertyUpdateMany,
    parcelUpdateMany,
  };
}

describe("PropertyService", () => {
  it("scopes manager property lists to granted property IDs", async () => {
    const { service, propertyFindMany, workspaceService } = createService();

    const result = await service.list(WORKSPACE_ID, createAuth());

    expect(workspaceService.resolveAuthorisedPropertyIds).toHaveBeenCalledWith(
      expect.any(Object),
      WORKSPACE_ID,
      "property.consult",
    );
    expect(propertyFindMany).toHaveBeenCalledWith({
      where: { workspaceId: WORKSPACE_ID, id: { in: [PROPERTY_ID] } },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    expect(result[0].declaredAreaHa).toBe("4.25");
    expect(result[0].oliveVarieties).toEqual(["Picual"]);
  });

  it("allows only workspace owners to create properties", async () => {
    const ownerOnlyCheck = vi.fn().mockResolvedValue(undefined);
    const { service, propertyCreate } = createService({
      role: "owner",
      assertWorkspaceAccess: ownerOnlyCheck,
    });

    await service.create(WORKSPACE_ID, createAuth(), {
      name: "Finca Norte",
      textualLocation: "Jaen",
      declaredAreaHa: null,
      oliveVarieties: null,
    });

    expect(ownerOnlyCheck).toHaveBeenCalledWith(createAuth(), WORKSPACE_ID, {
      ownerOnly: true,
    });
    expect(propertyCreate).toHaveBeenCalledWith({
      data: {
        workspaceId: WORKSPACE_ID,
        createdByUserId: USER_ID,
        name: "Finca Norte",
        textualLocation: "Jaen",
        declaredAreaHa: null,
        oliveVarieties: Prisma.DbNull,
      },
    });
  });

  it("does not create a property when the owner-only check denies access", async () => {
    const ownerOnlyCheck = vi.fn().mockRejectedValue(new ForbiddenException());
    const { service, propertyCreate } = createService({
      assertWorkspaceAccess: ownerOnlyCheck,
    });

    await expect(
      service.create(WORKSPACE_ID, createAuth(), {
        name: "Finca Norte",
        textualLocation: "Jaen",
        declaredAreaHa: null,
        oliveVarieties: null,
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(propertyCreate).not.toHaveBeenCalled();
  });

  it("checks property-scoped grants and uses optimistic revisions for updates", async () => {
    const propertyFindUnique = vi
      .fn()
      .mockResolvedValueOnce(property())
      .mockResolvedValueOnce(property({ name: "Finca Sur", revision: 2 }));
    const propertyUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const accessCheck = vi.fn().mockResolvedValue(undefined);
    const service = new PropertyService(
      {
        property: {
          findUnique: propertyFindUnique,
          updateMany: propertyUpdateMany,
        },
      } as unknown as PrismaService,
      {
        assertWorkspaceAccess: accessCheck,
      } as unknown as WorkspaceService,
    );

    const updated = await service.update(
      WORKSPACE_ID,
      PROPERTY_ID,
      createAuth(),
      { baseRevision: 1, name: "Finca Sur" },
    );

    expect(accessCheck).toHaveBeenCalledWith(createAuth(), WORKSPACE_ID, {
      operationCode: "property.manage",
      propertyId: PROPERTY_ID,
    });
    expect(propertyUpdateMany).toHaveBeenCalledWith({
      where: { workspaceId: WORKSPACE_ID, id: PROPERTY_ID, revision: 1 },
      data: { name: "Finca Sur", revision: { increment: 1 } },
    });
    expect(updated.revision).toBe(2);
    expect(updated.name).toBe("Finca Sur");
  });

  it("scopes parcel reads to the parent property's parcel grant", async () => {
    const { service, parcelFindMany, workspaceService } = createService();

    const result = await service.listParcels(WORKSPACE_ID, PROPERTY_ID, createAuth());

    expect(workspaceService.assertWorkspaceAccess).toHaveBeenCalledWith(
      expect.any(Object),
      WORKSPACE_ID,
      { operationCode: "parcel.consult", propertyId: PROPERTY_ID },
    );
    expect(parcelFindMany).toHaveBeenCalledWith({
      where: { workspaceId: WORKSPACE_ID, propertyId: PROPERTY_ID },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    expect(result[0].propertyId).toBe(PROPERTY_ID);
  });

  it("rejects creating parcels under archived properties", async () => {
    const parcelCreate = vi.fn();
    const { service } = createService({
      propertyById: property({ archivedAt: new Date("2026-12-28T10:00:00.000Z") }),
      parcelCreate,
    });

    await expect(
      service.createParcel(WORKSPACE_ID, PROPERTY_ID, createAuth(), {
        name: "Parcela B",
        declaredAreaHa: null,
        oliveVarieties: null,
      }),
    ).rejects.toThrow(ConflictException);
    expect(parcelCreate).not.toHaveBeenCalled();
  });

  it("prevents a parcel ID from being edited through a different parent property", async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const parcelUpdateMany = vi.fn();
    const { service } = createService({ findFirst, parcelUpdateMany });

    await expect(
      service.updateParcel(
        WORKSPACE_ID,
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        PARCEL_ID,
        createAuth(),
        { baseRevision: 1, name: "Renamed" },
      ),
    ).rejects.toThrow(NotFoundException);
    expect(parcelUpdateMany).not.toHaveBeenCalled();
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        workspaceId: WORKSPACE_ID,
        propertyId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        id: PARCEL_ID,
      },
    });
  });

  it("archives a parcel instead of deleting it", async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce(parcel())
      .mockResolvedValueOnce(
        parcel({ archivedAt: new Date("2026-12-29T11:00:00.000Z"), revision: 2 }),
      );
    const parcelUpdateMany = vi.fn().mockResolvedValue({ count: 1 });
    const { service } = createService({ findFirst, parcelUpdateMany });

    const result = await service.archiveParcel(
      WORKSPACE_ID,
      PROPERTY_ID,
      PARCEL_ID,
      createAuth(),
      { baseRevision: 1 },
    );

    expect(parcelUpdateMany).toHaveBeenCalledWith({
      where: {
        workspaceId: WORKSPACE_ID,
        propertyId: PROPERTY_ID,
        id: PARCEL_ID,
        revision: 1,
        archivedAt: null,
      },
      data: { archivedAt: expect.any(Date), revision: { increment: 1 } },
    });
    expect(result.archivedAt).toBe("2026-12-29T11:00:00.000Z");
  });
});
