const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { test } = require("node:test");

test(
  "enforces property and parcel API authorization and persistence in PostgreSQL",
  { timeout: 30_000 },
  async (t) => {
    assert.ok(
      process.env.TEST_DATABASE_URL,
      "Set TEST_DATABASE_URL to a disposable PostgreSQL database with migrations applied.",
    );
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

    const { NestFactory } = require("@nestjs/core");
    const { AppModule } = require("../dist/app.module.js");
    const { PrismaService } = require("../dist/prisma/prisma.service.js");
    const { hashToken } = require("../dist/modules/auth/auth.crypto.js");
    const app = await NestFactory.create(AppModule, {
      abortOnError: false,
      logger: false,
    });
    t.after(() => app.close());
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");

    const prisma = app.get(PrismaService);
    const baseUrl = `${await app.getUrl()}/api`;
    const runId = randomBytes(6).toString("hex");
    const now = new Date();
    const sessionExpiry = new Date(now.getTime() + 60 * 60 * 1000);
    const workspaceIds = [];
    const userIds = [];

    async function request(path, { method = "GET", token, body } = {}) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
          ...(token ? { authorization: `Bearer ${token}` } : {}),
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(5_000),
      });
      const raw = await response.text();
      return {
        status: response.status,
        body: raw ? JSON.parse(raw) : null,
      };
    }

    async function addGrant(membershipId, propertyId, operationCodes) {
      await prisma.accessGrant.createMany({
        data: operationCodes.map((operationCode) => ({
          workspaceId,
          membershipId,
          propertyId,
          operationCode,
        })),
      });
    }

    async function createSession(userId) {
      const token = randomBytes(32).toString("base64url");
      await prisma.authSession.create({
        data: {
          userId,
          tokenHash: hashToken(token),
          deviceLabel: "property-integration",
          lastValidatedAt: now,
          offlineExpiresAt: sessionExpiry,
          expiresAt: sessionExpiry,
        },
      });
      return token;
    }

    let workspaceId;
    try {
      const [migration] = await prisma.$queryRaw`
        SELECT EXISTS (
          SELECT 1 FROM "_prisma_migrations"
          WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
        ) AS migrated
      `;
      assert.equal(migration.migrated, true, "Database migrations must be applied.");

      const owner = await prisma.user.create({
        data: {
          name: "Property API Owner",
          normalisedEmail: `property-owner-${runId}@example.test`,
          emailVerifiedAt: now,
          accountStatus: "active",
        },
      });
      userIds.push(owner.id);
      const manager = await prisma.user.create({
        data: {
          name: "Property API Manager",
          normalisedEmail: `property-manager-${runId}@example.test`,
          emailVerifiedAt: now,
          accountStatus: "active",
        },
      });
      userIds.push(manager.id);

      const workspace = await prisma.workspace.create({
        data: {
          name: `Property API ${runId}`,
          businessTimezone: "Europe/Madrid",
          status: "active",
        },
      });
      workspaceId = workspace.id;
      workspaceIds.push(workspaceId);

      const ownerMembership = await prisma.workspaceMembership.create({
        data: {
          workspaceId,
          userId: owner.id,
          workspaceRole: "owner",
          accessStatus: "active",
        },
      });
      const managerMembership = await prisma.workspaceMembership.create({
        data: {
          workspaceId,
          userId: manager.id,
          workspaceRole: "manager",
          accessStatus: "active",
        },
      });
      const ownerToken = await createSession(owner.id);
      const managerToken = await createSession(manager.id);

      const foreignWorkspace = await prisma.workspace.create({
        data: {
          name: `Unrelated workspace ${runId}`,
          businessTimezone: "Europe/Madrid",
          status: "active",
        },
      });
      workspaceIds.push(foreignWorkspace.id);

      const unauthenticated = await request(
        `/workspace/${workspaceId}/properties`,
      );
      assert.equal(unauthenticated.status, 401);

      const created = await request(`/workspace/${workspaceId}/properties`, {
        method: "POST",
        token: ownerToken,
        body: {
          name: "Integration Grove",
          textualLocation: "Jaen",
          declaredAreaHa: "2.50",
          oliveVarieties: ["Picual"],
        },
      });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      assert.equal(created.body.declaredAreaHa, "2.5");
      assert.deepEqual(created.body.oliveVarieties, ["Picual"]);
      assert.equal(created.body.revision, 1);
      assert.equal(
        "createdByUserId" in created.body,
        false,
        "Internal creator ID must not be exposed in the response.",
      );
      const propertyId = created.body.id;
      const storedProperty = await prisma.property.findUnique({
        where: { workspaceId_id: { workspaceId, id: propertyId } },
      });
      assert.equal(storedProperty.declaredAreaHa.toString(), "2.5");
      assert.deepEqual(storedProperty.oliveVarieties, ["Picual"]);

      const otherProperty = await request(`/workspace/${workspaceId}/properties`, {
        method: "POST",
        token: ownerToken,
        body: { name: "Unshared Grove", textualLocation: "Cordoba" },
      });
      assert.equal(otherProperty.status, 201, JSON.stringify(otherProperty.body));
      const storedOtherProperty = await prisma.property.findUnique({
        where: {
          workspaceId_id: { workspaceId, id: otherProperty.body.id },
        },
      });
      assert.equal(storedOtherProperty.declaredAreaHa, null);
      assert.equal(storedOtherProperty.oliveVarieties, null);

      const managerEmptyList = await request(
        `/workspace/${workspaceId}/properties`,
        { token: managerToken },
      );
      assert.equal(managerEmptyList.status, 200);
      assert.deepEqual(managerEmptyList.body, []);

      const propertyCountBeforeDeniedCreate = await prisma.property.count({
        where: { workspaceId },
      });
      const managerCreate = await request(`/workspace/${workspaceId}/properties`, {
        method: "POST",
        token: managerToken,
        body: { name: "Should not exist", textualLocation: "Jaen" },
      });
      assert.equal(managerCreate.status, 403);
      assert.equal(
        await prisma.property.count({ where: { workspaceId } }),
        propertyCountBeforeDeniedCreate,
        "A denied property create must not persist a row.",
      );

      await addGrant(managerMembership.id, propertyId, ["property.consult"]);
      const managerList = await request(`/workspace/${workspaceId}/properties`, {
        token: managerToken,
      });
      assert.equal(managerList.status, 200);
      assert.deepEqual(managerList.body.map((row) => row.id), [propertyId]);
      assert.equal(
        (
          await request(
            `/workspace/${workspaceId}/properties/${otherProperty.body.id}`,
            { token: managerToken },
          )
        ).status,
        403,
        "A manager must not read an ungranted property.",
      );
      assert.equal(
        (
          await request(`/workspace/${foreignWorkspace.id}/properties`, {
            token: ownerToken,
          })
        ).status,
        403,
        "A workspace membership must not cross workspace boundaries.",
      );

      const manageDenied = await request(
        `/workspace/${workspaceId}/properties/${propertyId}`,
        {
          method: "PATCH",
          token: managerToken,
          body: { baseRevision: 1, name: "Not authorized" },
        },
      );
      assert.equal(manageDenied.status, 403);

      const propertyParcelListDenied = await request(
        `/workspace/${workspaceId}/properties/${propertyId}/parcels`,
        { token: managerToken },
      );
      assert.equal(propertyParcelListDenied.status, 403);
      const parcelCreateDenied = await request(
        `/workspace/${workspaceId}/properties/${propertyId}/parcels`,
        {
          method: "POST",
          token: managerToken,
          body: { name: "Denied Parcel" },
        },
      );
      assert.equal(parcelCreateDenied.status, 403);

      await addGrant(managerMembership.id, propertyId, [
        "property.manage",
        "parcel.consult",
        "parcel.manage",
      ]);
      const stillOwnerOnly = await request(`/workspace/${workspaceId}/properties`, {
        method: "POST",
        token: managerToken,
        body: { name: "Still denied", textualLocation: "Jaen" },
      });
      assert.equal(stillOwnerOnly.status, 403);

      const invalidProperty = await request(
        `/workspace/${workspaceId}/properties`,
        {
          method: "POST",
          token: ownerToken,
          body: { name: "Missing location" },
        },
      );
      assert.equal(invalidProperty.status, 400);

      const updatedProperty = await request(
        `/workspace/${workspaceId}/properties/${propertyId}`,
        {
          method: "PATCH",
          token: managerToken,
          body: {
            baseRevision: 1,
            name: "Renamed Grove",
            oliveVarieties: null,
          },
        },
      );
      assert.equal(updatedProperty.status, 200, JSON.stringify(updatedProperty.body));
      assert.equal(updatedProperty.body.name, "Renamed Grove");
      assert.equal(updatedProperty.body.revision, 2);
      assert.equal(updatedProperty.body.oliveVarieties, null);

      const stalePropertyUpdate = await request(
        `/workspace/${workspaceId}/properties/${propertyId}`,
        {
          method: "PATCH",
          token: managerToken,
          body: { baseRevision: 1, name: "Stale Rename" },
        },
      );
      assert.equal(stalePropertyUpdate.status, 409);
      assert.equal(
        (
          await prisma.property.findUnique({
            where: { workspaceId_id: { workspaceId, id: propertyId } },
          })
        ).name,
        "Renamed Grove",
      );

      const parcelsBefore = await request(
        `/workspace/${workspaceId}/properties/${propertyId}/parcels`,
        { token: managerToken },
      );
      assert.equal(parcelsBefore.status, 200);
      assert.deepEqual(parcelsBefore.body, []);

      const createdParcel = await request(
        `/workspace/${workspaceId}/properties/${propertyId}/parcels`,
        {
          method: "POST",
          token: managerToken,
          body: {
            name: "Parcel One",
            declaredAreaHa: "1.25",
            oliveVarieties: ["Arbequina"],
          },
        },
      );
      assert.equal(createdParcel.status, 201, JSON.stringify(createdParcel.body));
      assert.equal(createdParcel.body.propertyId, propertyId);
      assert.equal(createdParcel.body.declaredAreaHa, "1.25");
      const parcelId = createdParcel.body.id;
      assert.equal(
        await prisma.parcel.count({ where: { workspaceId, propertyId, id: parcelId } }),
        1,
      );

      await addGrant(managerMembership.id, otherProperty.body.id, ["parcel.manage"]);
      const wrongParentEdit = await request(
        `/workspace/${workspaceId}/properties/${otherProperty.body.id}/parcels/${parcelId}`,
        {
          method: "PATCH",
          token: managerToken,
          body: { baseRevision: 1, name: "Cross-property edit" },
        },
      );
      assert.equal(wrongParentEdit.status, 404);

      const updatedParcel = await request(
        `/workspace/${workspaceId}/properties/${propertyId}/parcels/${parcelId}`,
        {
          method: "PATCH",
          token: managerToken,
          body: {
            baseRevision: 1,
            name: "Parcel One Updated",
            oliveVarieties: null,
          },
        },
      );
      assert.equal(updatedParcel.status, 200, JSON.stringify(updatedParcel.body));
      assert.equal(updatedParcel.body.revision, 2);
      assert.equal(updatedParcel.body.oliveVarieties, null);
      assert.equal(
        (await prisma.parcel.findUnique({ where: { id: parcelId } })).oliveVarieties,
        null,
      );
      const staleParcelUpdate = await request(
        `/workspace/${workspaceId}/properties/${propertyId}/parcels/${parcelId}`,
        {
          method: "PATCH",
          token: managerToken,
          body: { baseRevision: 1, name: "Stale Parcel Edit" },
        },
      );
      assert.equal(staleParcelUpdate.status, 409);

      const archivedParcel = await request(
        `/workspace/${workspaceId}/properties/${propertyId}/parcels/${parcelId}/archive`,
        {
          method: "POST",
          token: managerToken,
          body: { baseRevision: 2 },
        },
      );
      assert.equal(archivedParcel.status, 200);
      assert.ok(archivedParcel.body.archivedAt);
      assert.equal(
        await prisma.parcel.count({ where: { workspaceId, propertyId, id: parcelId } }),
        1,
        "Archival must preserve the parcel row.",
      );

      const archivedProperty = await request(
        `/workspace/${workspaceId}/properties/${propertyId}/archive`,
        {
          method: "POST",
          token: managerToken,
          body: { baseRevision: 2 },
        },
      );
      assert.equal(archivedProperty.status, 200);
      assert.equal(archivedProperty.body.revision, 3);
      const storedArchivedProperty = await prisma.property.findUnique({
        where: { workspaceId_id: { workspaceId, id: propertyId } },
      });
      assert.ok(storedArchivedProperty.archivedAt);
      assert.equal(storedArchivedProperty.revision, 3);

      const createUnderArchivedProperty = await request(
        `/workspace/${workspaceId}/properties/${propertyId}/parcels`,
        {
          method: "POST",
          token: managerToken,
          body: { name: "Not allowed" },
        },
      );
      assert.equal(createUnderArchivedProperty.status, 409);
    } finally {
      if (workspaceIds.length > 0) {
        await prisma.parcel.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.accessGrant.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.property.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.workspaceMembership.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.workspace.deleteMany({
          where: { id: { in: workspaceIds } },
        });
      }
      if (userIds.length > 0) {
        await prisma.authSession.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    }
  },
);
