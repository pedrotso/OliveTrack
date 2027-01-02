const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { test } = require("node:test");

test(
  "enforces campaign grants, scoped coverage, lifecycle, and PostgreSQL persistence",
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
      logger: ["error"],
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
          deviceLabel: "campaign-integration",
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
          name: "Campaign API Owner",
          normalisedEmail: `campaign-owner-${runId}@example.test`,
          emailVerifiedAt: now,
          accountStatus: "active",
        },
      });
      userIds.push(owner.id);
      const manager = await prisma.user.create({
        data: {
          name: "Campaign API Manager",
          normalisedEmail: `campaign-manager-${runId}@example.test`,
          emailVerifiedAt: now,
          accountStatus: "active",
        },
      });
      userIds.push(manager.id);
      const workspace = await prisma.workspace.create({
        data: {
          name: `Campaign API ${runId}`,
          businessTimezone: "Europe/Madrid",
          status: "active",
        },
      });
      workspaceId = workspace.id;
      workspaceIds.push(workspaceId);

      await prisma.workspaceMembership.createMany({
        data: [
          {
            workspaceId,
            userId: owner.id,
            workspaceRole: "owner",
            accessStatus: "active",
          },
          {
            workspaceId,
            userId: manager.id,
            workspaceRole: "manager",
            accessStatus: "active",
          },
        ],
      });
      const managerMembership = await prisma.workspaceMembership.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: manager.id } },
      });
      const ownerToken = await createSession(owner.id);
      const managerToken = await createSession(manager.id);

      const property1 = await prisma.property.create({
        data: {
          workspaceId,
          createdByUserId: owner.id,
          name: "Campaign Grove One",
          textualLocation: "Jaen",
        },
      });
      const property2 = await prisma.property.create({
        data: {
          workspaceId,
          createdByUserId: owner.id,
          name: "Campaign Grove Two",
          textualLocation: "Cordoba",
        },
      });
      const parcel1 = await prisma.parcel.create({
        data: { workspaceId, propertyId: property1.id, name: "Parcel One" },
      });
      const parcel2 = await prisma.parcel.create({
        data: { workspaceId, propertyId: property2.id, name: "Parcel Two" },
      });

      const unauthenticated = await request(
        `/workspace/${workspaceId}/campaigns`,
      );
      assert.equal(unauthenticated.status, 401);

      const ownerCreated = await request(`/workspace/${workspaceId}/campaigns`, {
        method: "POST",
        token: ownerToken,
        body: {
          name: "Cross-property campaign",
          plannedStartDate: "2026-10-01",
          coverage: [
            { propertyId: property1.id, parcelId: null },
            { propertyId: property2.id, parcelId: parcel2.id },
          ],
        },
      });
      assert.equal(ownerCreated.status, 201, JSON.stringify(ownerCreated.body));
      assert.equal(ownerCreated.body.lifecycleStatus, "planned");
      assert.equal(ownerCreated.body.revision, 1);
      assert.deepEqual(
        await prisma.campaignCoverage.count({
          where: { workspaceId, campaignId: ownerCreated.body.id },
        }),
        2,
      );

      assert.equal(
        (
          await request(`/workspace/${workspaceId}/campaigns/${ownerCreated.body.id}`, {
            token: managerToken,
          })
        ).status,
        404,
        "A manager with no campaign consultation grants must not see the campaign.",
      );
      await addGrant(managerMembership.id, property1.id, ["campaign.consult"]);
      const managerCampaign = await request(
        `/workspace/${workspaceId}/campaigns/${ownerCreated.body.id}`,
        { token: managerToken },
      );
      assert.equal(managerCampaign.status, 200);
      assert.deepEqual(managerCampaign.body.coverage, [
        { propertyId: property1.id, parcelId: null },
      ]);

      const campaignCountBeforeDeniedCreate = await prisma.harvestCampaign.count({
        where: { workspaceId },
      });
      const deniedCreate = await request(`/workspace/${workspaceId}/campaigns`, {
        method: "POST",
        token: managerToken,
        body: {
          name: "Not authorized",
          plannedStartDate: "2026-10-02",
          coverage: [{ propertyId: property1.id, parcelId: null }],
        },
      });
      assert.equal(deniedCreate.status, 403);
      assert.equal(
        await prisma.harvestCampaign.count({ where: { workspaceId } }),
        campaignCountBeforeDeniedCreate,
        "A denied create must not persist a campaign.",
      );

      await addGrant(managerMembership.id, property1.id, [
        "campaign.create",
        "campaign.coverage.manage",
      ]);
      const partialGrantCreate = await request(
        `/workspace/${workspaceId}/campaigns`,
        {
          method: "POST",
          token: managerToken,
          body: {
            name: "Partially authorized",
            plannedStartDate: "2026-10-03",
            coverage: [
              { propertyId: property1.id, parcelId: null },
              { propertyId: property2.id, parcelId: parcel2.id },
            ],
          },
        },
      );
      assert.equal(partialGrantCreate.status, 403);
      assert.equal(
        await prisma.harvestCampaign.count({ where: { workspaceId } }),
        campaignCountBeforeDeniedCreate,
        "An incomplete multi-property grant must not persist a campaign.",
      );

      await addGrant(managerMembership.id, property2.id, [
        "campaign.create",
        "campaign.coverage.manage",
      ]);
      const invalidCoverage = await request(
        `/workspace/${workspaceId}/campaigns`,
        {
          method: "POST",
          token: managerToken,
          body: {
            name: "Mismatched parcel",
            plannedStartDate: "2026-10-03",
            coverage: [{ propertyId: property1.id, parcelId: parcel2.id }],
          },
        },
      );
      assert.equal(invalidCoverage.status, 400);
      assert.equal(
        await prisma.harvestCampaign.count({ where: { workspaceId } }),
        campaignCountBeforeDeniedCreate,
      );

      const duplicateCoverage = await request(
        `/workspace/${workspaceId}/campaigns`,
        {
          method: "POST",
          token: ownerToken,
          body: {
            name: "Duplicate coverage",
            plannedStartDate: "2026-10-04",
            coverage: [
              { propertyId: property1.id, parcelId: null },
              { propertyId: property1.id, parcelId: parcel1.id },
            ],
          },
        },
      );
      assert.equal(duplicateCoverage.status, 400);

      const managerCreated = await request(`/workspace/${workspaceId}/campaigns`, {
        method: "POST",
        token: managerToken,
        body: {
          name: "Manager campaign",
          plannedStartDate: "2026-10-05",
          coverage: [
            { propertyId: property1.id, parcelId: null },
            { propertyId: property2.id, parcelId: parcel2.id },
          ],
        },
      });
      assert.equal(managerCreated.status, 201, JSON.stringify(managerCreated.body));
      const campaignId = managerCreated.body.id;
      assert.equal(
        await prisma.campaignCoverage.count({ where: { workspaceId, campaignId } }),
        2,
      );

      const updated = await request(
        `/workspace/${workspaceId}/campaigns/${campaignId}`,
        {
          method: "PATCH",
          token: managerToken,
          body: {
            baseRevision: 1,
            name: "Manager campaign updated",
            coverage: [
              { propertyId: property1.id, parcelId: parcel1.id },
              { propertyId: property2.id, parcelId: parcel2.id },
            ],
          },
        },
      );
      assert.equal(updated.status, 200, JSON.stringify(updated.body));
      assert.equal(updated.body.name, "Manager campaign updated");
      assert.equal(updated.body.revision, 2);
      assert.deepEqual(
        updated.body.coverage,
        [
          { propertyId: property1.id, parcelId: parcel1.id },
          { propertyId: property2.id, parcelId: parcel2.id },
        ].sort((a, b) => a.propertyId.localeCompare(b.propertyId)),
      );
      assert.equal(
        await prisma.campaignCoverage.count({
          where: { workspaceId, campaignId, parcelId: { not: null } },
        }),
        2,
        "Coverage replacement must persist the normalized property/parcel rows.",
      );

      const staleUpdate = await request(
        `/workspace/${workspaceId}/campaigns/${campaignId}`,
        {
          method: "PATCH",
          token: managerToken,
          body: { baseRevision: 1, name: "Stale edit" },
        },
      );
      assert.equal(staleUpdate.status, 409);

      const lifecycleDenied = await request(
        `/workspace/${workspaceId}/campaigns/${campaignId}/start`,
        {
          method: "POST",
          token: managerToken,
          body: { baseRevision: 2, actualStartDate: "2026-10-10" },
        },
      );
      assert.equal(lifecycleDenied.status, 403);
      assert.equal(
        (
          await prisma.harvestCampaign.findUnique({ where: { id: campaignId } })
        ).lifecycleStatus,
        "planned",
      );

      await addGrant(managerMembership.id, property1.id, [
        "campaign.lifecycle.manage",
      ]);
      const partialLifecycleGrant = await request(
        `/workspace/${workspaceId}/campaigns/${campaignId}/start`,
        {
          method: "POST",
          token: managerToken,
          body: { baseRevision: 2, actualStartDate: "2026-10-10" },
        },
      );
      assert.equal(partialLifecycleGrant.status, 403);

      await addGrant(managerMembership.id, property2.id, [
        "campaign.lifecycle.manage",
      ]);
      const started = await request(
        `/workspace/${workspaceId}/campaigns/${campaignId}/start`,
        {
          method: "POST",
          token: managerToken,
          body: { baseRevision: 2, actualStartDate: "2026-10-10" },
        },
      );
      assert.equal(started.status, 200, JSON.stringify(started.body));
      assert.equal(started.body.lifecycleStatus, "in_progress");
      assert.equal(started.body.revision, 3);

      const editStartedCampaign = await request(
        `/workspace/${workspaceId}/campaigns/${campaignId}`,
        {
          method: "PATCH",
          token: managerToken,
          body: { baseRevision: 3, name: "Cannot edit while running" },
        },
      );
      assert.equal(editStartedCampaign.status, 409);

      const invalidClose = await request(
        `/workspace/${workspaceId}/campaigns/${campaignId}/close`,
        {
          method: "POST",
          token: managerToken,
          body: { baseRevision: 3, actualEndDate: "2026-10-09" },
        },
      );
      assert.equal(invalidClose.status, 400);
      assert.equal(
        (
          await prisma.harvestCampaign.findUnique({ where: { id: campaignId } })
        ).lifecycleStatus,
        "in_progress",
      );

      const closed = await request(
        `/workspace/${workspaceId}/campaigns/${campaignId}/close`,
        {
          method: "POST",
          token: managerToken,
          body: { baseRevision: 3, actualEndDate: "2026-10-11" },
        },
      );
      assert.equal(closed.status, 200, JSON.stringify(closed.body));
      assert.equal(closed.body.lifecycleStatus, "closed");
      assert.equal(closed.body.revision, 4);
      const storedCampaign = await prisma.harvestCampaign.findUnique({
        where: { workspaceId_id: { workspaceId, id: campaignId } },
      });
      assert.equal(storedCampaign.lifecycleStatus, "closed");
      assert.equal(storedCampaign.actualStartDate.toISOString().slice(0, 10), "2026-10-10");
      assert.equal(storedCampaign.actualEndDate.toISOString().slice(0, 10), "2026-10-11");

      const repeatedClose = await request(
        `/workspace/${workspaceId}/campaigns/${campaignId}/close`,
        {
          method: "POST",
          token: managerToken,
          body: { baseRevision: 4, actualEndDate: "2026-10-12" },
        },
      );
      assert.equal(repeatedClose.status, 409);
    } finally {
      if (workspaceIds.length > 0) {
        await prisma.campaignCoverage.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.harvestCampaign.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.accessGrant.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.parcel.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.property.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.workspaceMembership.deleteMany({
          where: { workspaceId: { in: workspaceIds } },
        });
        await prisma.syncChangeFeed.deleteMany({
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
