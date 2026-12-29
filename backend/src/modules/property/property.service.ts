import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  type P5ParcelCreate,
  type P5ParcelUpdate,
  type P5PropertyCreate,
  type P5PropertyUpdate,
} from "@app/shared";
import { Prisma, type Parcel, type Property } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import type { AuthenticatedSessionContext } from "../auth/auth.types";
import { WorkspaceService } from "../workspace/workspace.service";
import { ParcelResponseDto, PropertyResponseDto } from "./property.dto";

@Injectable()
export class PropertyService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(WorkspaceService) private readonly workspaceService: WorkspaceService,
  ) {}

  async list(workspaceId: string, auth: AuthenticatedSessionContext) {
    const scope = await this.workspaceService.resolveAuthorisedPropertyIds(
      auth,
      workspaceId,
      "property.consult",
    );
    const rows = await this.prisma.property.findMany({
      where: {
        workspaceId,
        ...(!scope.allProperties ? { id: { in: scope.propertyIds } } : {}),
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => this.toPropertyResponse(row));
  }

  async get(
    workspaceId: string,
    propertyId: string,
    auth: AuthenticatedSessionContext,
  ) {
    await this.authorizeProperty(auth, workspaceId, propertyId, "property.consult");
    const property = await this.prisma.property.findUnique({
      where: { workspaceId_id: { workspaceId, id: propertyId } },
    });
    if (!property) {
      throw new NotFoundException("Property not found.");
    }
    return this.toPropertyResponse(property);
  }

  async create(
    workspaceId: string,
    auth: AuthenticatedSessionContext,
    input: P5PropertyCreate,
  ) {
    await this.workspaceService.assertWorkspaceAccess(auth, workspaceId, {
      ownerOnly: true,
    });
    const property = await this.prisma.property.create({
      data: {
        workspaceId,
        createdByUserId: auth.user.id,
        name: input.name,
        textualLocation: input.textualLocation,
        declaredAreaHa: input.declaredAreaHa,
        oliveVarieties:
          input.oliveVarieties === null ? Prisma.DbNull : input.oliveVarieties,
      },
    });
    return this.toPropertyResponse(property);
  }

  async update(
    workspaceId: string,
    propertyId: string,
    auth: AuthenticatedSessionContext,
    input: P5PropertyUpdate,
  ) {
    await this.authorizeProperty(auth, workspaceId, propertyId, "property.manage");
    const property = await this.prisma.property.findUnique({
      where: { workspaceId_id: { workspaceId, id: propertyId } },
    });
    if (!property) {
      throw new NotFoundException("Property not found.");
    }
    if (property.revision !== input.baseRevision) {
      throw new ConflictException("Property revision is out of date.");
    }

    const { baseRevision, ...changes } = input;
    const data: Prisma.PropertyUpdateManyMutationInput = {
      revision: { increment: 1 },
    };
    if (changes.name !== undefined) data.name = changes.name;
    if (changes.textualLocation !== undefined) {
      data.textualLocation = changes.textualLocation;
    }
    if (changes.declaredAreaHa !== undefined) {
      data.declaredAreaHa = changes.declaredAreaHa;
    }
    if (changes.oliveVarieties !== undefined) {
      data.oliveVarieties =
        changes.oliveVarieties === null ? Prisma.DbNull : changes.oliveVarieties;
    }

    const changed = await this.prisma.property.updateMany({
      where: { workspaceId, id: propertyId, revision: baseRevision },
      data,
    });
    if (changed.count !== 1) {
      throw new ConflictException("Property revision is out of date.");
    }

    const updated = await this.prisma.property.findUnique({
      where: { workspaceId_id: { workspaceId, id: propertyId } },
    });
    if (!updated) {
      throw new NotFoundException("Property not found.");
    }
    return this.toPropertyResponse(updated);
  }

  async archiveProperty(
    workspaceId: string,
    propertyId: string,
    auth: AuthenticatedSessionContext,
    input: { baseRevision: number },
  ) {
    await this.authorizeProperty(auth, workspaceId, propertyId, "property.manage");
    const property = await this.prisma.property.findUnique({
      where: { workspaceId_id: { workspaceId, id: propertyId } },
    });
    if (!property) {
      throw new NotFoundException("Property not found.");
    }
    if (property.revision !== input.baseRevision) {
      throw new ConflictException("Property revision is out of date.");
    }
    if (property.archivedAt !== null) {
      throw new ConflictException("Property is already archived.");
    }

    const archived = await this.prisma.property.updateMany({
      where: {
        workspaceId,
        id: propertyId,
        revision: input.baseRevision,
        archivedAt: null,
      },
      data: { archivedAt: new Date(), revision: { increment: 1 } },
    });
    if (archived.count !== 1) {
      throw new ConflictException("Property revision is out of date.");
    }

    const updated = await this.prisma.property.findUnique({
      where: { workspaceId_id: { workspaceId, id: propertyId } },
    });
    if (!updated) {
      throw new NotFoundException("Property not found.");
    }
    return this.toPropertyResponse(updated);
  }

  async listParcels(
    workspaceId: string,
    propertyId: string,
    auth: AuthenticatedSessionContext,
  ) {
    await this.authorizeProperty(auth, workspaceId, propertyId, "parcel.consult");
    await this.requireProperty(workspaceId, propertyId);
    const rows = await this.prisma.parcel.findMany({
      where: { workspaceId, propertyId },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => this.toParcelResponse(row));
  }

  async createParcel(
    workspaceId: string,
    propertyId: string,
    auth: AuthenticatedSessionContext,
    input: P5ParcelCreate,
  ) {
    await this.authorizeProperty(auth, workspaceId, propertyId, "parcel.manage");
    const property = await this.requireProperty(workspaceId, propertyId);
    if (property.archivedAt !== null) {
      throw new ConflictException("Cannot create a parcel for an archived property.");
    }

    const parcel = await this.prisma.parcel.create({
      data: {
        workspaceId,
        propertyId,
        createdByUserId: auth.user.id,
        name: input.name,
        declaredAreaHa: input.declaredAreaHa,
        oliveVarieties:
          input.oliveVarieties === null ? Prisma.DbNull : input.oliveVarieties,
      },
    });
    return this.toParcelResponse(parcel);
  }

  async updateParcel(
    workspaceId: string,
    propertyId: string,
    parcelId: string,
    auth: AuthenticatedSessionContext,
    input: P5ParcelUpdate,
  ) {
    await this.authorizeProperty(auth, workspaceId, propertyId, "parcel.manage");
    const parcel = await this.findParcel(workspaceId, propertyId, parcelId);
    if (!parcel) {
      throw new NotFoundException("Parcel not found in this property.");
    }
    if (parcel.revision !== input.baseRevision) {
      throw new ConflictException("Parcel revision is out of date.");
    }

    const { baseRevision, ...changes } = input;
    const data: Prisma.ParcelUpdateManyMutationInput = {
      revision: { increment: 1 },
    };
    if (changes.name !== undefined) data.name = changes.name;
    if (changes.declaredAreaHa !== undefined) {
      data.declaredAreaHa = changes.declaredAreaHa;
    }
    if (changes.oliveVarieties !== undefined) {
      data.oliveVarieties =
        changes.oliveVarieties === null ? Prisma.DbNull : changes.oliveVarieties;
    }

    const changed = await this.prisma.parcel.updateMany({
      where: { workspaceId, propertyId, id: parcelId, revision: baseRevision },
      data,
    });
    if (changed.count !== 1) {
      throw new ConflictException("Parcel revision is out of date.");
    }

    const updated = await this.findParcel(workspaceId, propertyId, parcelId);
    if (!updated) {
      throw new NotFoundException("Parcel not found in this property.");
    }
    return this.toParcelResponse(updated);
  }

  async archiveParcel(
    workspaceId: string,
    propertyId: string,
    parcelId: string,
    auth: AuthenticatedSessionContext,
    input: { baseRevision: number },
  ) {
    await this.authorizeProperty(auth, workspaceId, propertyId, "parcel.manage");
    const parcel = await this.findParcel(workspaceId, propertyId, parcelId);
    if (!parcel) {
      throw new NotFoundException("Parcel not found in this property.");
    }
    if (parcel.revision !== input.baseRevision) {
      throw new ConflictException("Parcel revision is out of date.");
    }
    if (parcel.archivedAt !== null) {
      throw new ConflictException("Parcel is already archived.");
    }

    const archived = await this.prisma.parcel.updateMany({
      where: {
        workspaceId,
        propertyId,
        id: parcelId,
        revision: input.baseRevision,
        archivedAt: null,
      },
      data: { archivedAt: new Date(), revision: { increment: 1 } },
    });
    if (archived.count !== 1) {
      throw new ConflictException("Parcel revision is out of date.");
    }

    const updated = await this.findParcel(workspaceId, propertyId, parcelId);
    if (!updated) {
      throw new NotFoundException("Parcel not found in this property.");
    }
    return this.toParcelResponse(updated);
  }

  private authorizeProperty(
    auth: AuthenticatedSessionContext,
    workspaceId: string,
    propertyId: string,
    operationCode:
      | "property.consult"
      | "property.manage"
      | "parcel.consult"
      | "parcel.manage",
  ) {
    return this.workspaceService.assertWorkspaceAccess(auth, workspaceId, {
      operationCode,
      propertyId,
    });
  }

  private requireProperty(workspaceId: string, propertyId: string) {
    return this.prisma.property.findUnique({
      where: { workspaceId_id: { workspaceId, id: propertyId } },
    }).then((property) => {
      if (!property) {
        throw new NotFoundException("Property not found.");
      }
      return property;
    });
  }

  private findParcel(workspaceId: string, propertyId: string, parcelId: string) {
    return this.prisma.parcel.findFirst({
      where: { workspaceId, propertyId, id: parcelId },
    });
  }

  private toPropertyResponse(property: Property) {
    return PropertyResponseDto.schema.parse({
      ...property,
      declaredAreaHa: property.declaredAreaHa?.toString() ?? null,
      createdAt: property.createdAt.toISOString(),
      updatedAt: property.updatedAt.toISOString(),
      archivedAt: property.archivedAt?.toISOString() ?? null,
    });
  }

  private toParcelResponse(parcel: Parcel) {
    return ParcelResponseDto.schema.parse({
      ...parcel,
      declaredAreaHa: parcel.declaredAreaHa?.toString() ?? null,
      createdAt: parcel.createdAt.toISOString(),
      updatedAt: parcel.updatedAt.toISOString(),
      archivedAt: parcel.archivedAt?.toISOString() ?? null,
    });
  }
}
