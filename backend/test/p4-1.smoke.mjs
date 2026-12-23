import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const port = process.env.PORT ?? "3001";
const baseUrl = (process.env.API_BASE_URL ?? `http://localhost:${port}/api`).replace(
  /\/$/,
  "",
);
const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";
const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "admin@olivetrack.es")
  .trim()
  .toLowerCase();
const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is missing. Run with --env-file=backend/.env.");
}
if (!adminPassword) {
  throw new Error("Set SEED_ADMIN_PASSWORD to match the seeded technical_administrator.");
}

const runId = randomBytes(4).toString("hex");
const ownerEmail = `smoke-owner-${runId}@olivetrack.es`;
const ownerPassword = `OwnerSecret!${runId}`;
const ownerPassword2 = `OwnerNext!${runId}`;
const ownerPassword3 = `OwnerReset!${runId}`;
const managerEmail = `smoke-mgr-${runId}@olivetrack.es`;
const managerPassword = `ManagerSecret!${runId}`;

const prisma = new PrismaClient();
const createdUserIds = [];
let createdWorkspaceId = null;
let adminSessionToken = null;

async function api(path, { method = "GET", token, body, headers = {} } = {}) {
  let res;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new Error(
      `Could not reach ${baseUrl}${path}. Is the backend running? (${err.message})`,
    );
  }

  const raw = await res.text();
  let json = null;
  if (raw) {
    try {
      json = JSON.parse(raw);
    } catch {
      json = raw;
    }
  }
  return { status: res.status, headers: res.headers, body: json };
}

function step(label) {
  console.log(`  OK  ${label}`);
}

try {
  console.log(`Running P4.1 live smoke test against ${baseUrl} (runId=${runId})`);

  // 1. CORS PATCH preflight
  const cors = await api("/auth/password", {
    method: "OPTIONS",
    headers: {
      origin: webOrigin,
      "access-control-request-method": "PATCH",
    },
  });
  const allowedMethods = cors.headers.get("access-control-allow-methods") ?? "";
  assert.ok(
    allowedMethods.toUpperCase().includes("PATCH"),
    `Expected CORS Allow-Methods to include PATCH, got: '${allowedMethods}'`,
  );
  step("CORS preflight allows PATCH");

  // 2. Seeded technical_administrator login
  const adminLogin = await api("/auth/login", {
    method: "POST",
    body: { email: adminEmail, password: adminPassword, deviceLabel: "smoke-admin" },
  });
  assert.equal(adminLogin.status, 200, JSON.stringify(adminLogin.body));
  assert.equal(adminLogin.body.user.systemRole, "technical_administrator");
  adminSessionToken = adminLogin.body.sessionToken;
  step("technical_administrator login");

  // 3. Provision owner (invalid timezone rejected, valid succeeds, duplicate returns 409)
  const badTz = await api("/admin/provisioning/owners", {
    method: "POST",
    token: adminSessionToken,
    body: {
      ownerName: "Smoke Owner",
      ownerEmail,
      workspaceName: `Finca Smoke ${runId}`,
      businessTimezone: "Mars/Olympus",
    },
  });
  assert.equal(badTz.status, 400);

  const provisioned = await api("/admin/provisioning/owners", {
    method: "POST",
    token: adminSessionToken,
    body: {
      ownerName: "Smoke Owner",
      ownerEmail: ownerEmail.toUpperCase(),
      workspaceName: `Finca Smoke ${runId}`,
      businessTimezone: "Europe/Madrid",
    },
  });
  assert.equal(provisioned.status, 201, JSON.stringify(provisioned.body));
  assert.ok(
    provisioned.body.devToken,
    "Missing devToken. Set AUTH_DEV_EXPOSE_TOKENS=true in backend/.env.",
  );
  const ownerId = provisioned.body.owner.id;
  createdUserIds.push(ownerId);
  createdWorkspaceId = provisioned.body.workspace.id;
  const firstActivationToken = provisioned.body.devToken;

  const duplicate = await api("/admin/provisioning/owners", {
    method: "POST",
    token: adminSessionToken,
    body: {
      ownerName: "Duplicate Owner",
      ownerEmail,
      workspaceName: "Should Fail",
      businessTimezone: "Europe/Madrid",
    },
  });
  assert.equal(duplicate.status, 409);
  step("owner provisioning, email normalisation, timezone check, and unique email 409");

  // 4. Resend activation invalidates old token; activate with new token
  const resent = await api("/admin/provisioning/owners/resend-activation", {
    method: "POST",
    token: adminSessionToken,
    body: { ownerEmail },
  });
  assert.equal(resent.status, 200, JSON.stringify(resent.body));
  const freshActivationToken = resent.body.devToken;
  assert.ok(freshActivationToken && freshActivationToken !== firstActivationToken);

  const staleActivate = await api("/auth/activate", {
    method: "POST",
    body: { token: firstActivationToken, password: ownerPassword },
  });
  assert.equal(staleActivate.status, 401);

  const activated = await api("/auth/activate", {
    method: "POST",
    body: {
      token: freshActivationToken,
      password: ownerPassword,
      deviceLabel: "smoke-owner",
    },
  });
  assert.equal(activated.status, 200, JSON.stringify(activated.body));
  assert.equal(activated.body.user.id, ownerId);
  assert.equal(activated.body.user.accountStatus, "active");
  assert.equal(activated.body.memberships[0].workspaceId, createdWorkspaceId);
  assert.equal(activated.body.memberships[0].workspaceRole, "owner");
  let ownerToken = activated.body.sessionToken;
  step("resend activation invalidates old token and activates existing owner/workspace");

  // 5. Role separation (admin blocked from workspace; owner blocked from provisioning)
  const adminBlocked = await api(`/workspace/${createdWorkspaceId}/memberships`, {
    token: adminSessionToken,
  });
  assert.equal(adminBlocked.status, 403);

  const ownerBlocked = await api("/admin/provisioning/owners", {
    method: "POST",
    token: ownerToken,
    body: {
      ownerName: "Nope",
      ownerEmail: `nope-${runId}@olivetrack.es`,
      workspaceName: "Nope",
      businessTimezone: "Europe/Madrid",
    },
  });
  assert.equal(ownerBlocked.status, 403);
  step("technical_administrator and owner role isolation");

  // 6. Seed Property and Worker directly in Postgres (no HTTP routes for them yet)
  const property = await prisma.property.create({
    data: {
      workspaceId: createdWorkspaceId,
      createdByUserId: ownerId,
      name: `Parcela Smoke ${runId}`,
      textualLocation: "Jaén",
    },
  });
  const worker = await prisma.worker.create({
    data: {
      workspaceId: createdWorkspaceId,
      createdByUserId: ownerId,
      fullName: `Worker Smoke ${runId}`,
      telephone: "+34600000001",
      officialIdType: "dni",
      officialIdCountry: "ES",
      officialIdNumber: "12345678Z",
    },
  });
  step("seeded Property and Worker rows in Postgres");

  // 7. Create & revoke a throwaway invite, then create & accept the real invite
  const throwawayInvite = await api(`/workspace/${createdWorkspaceId}/invitations`, {
    method: "POST",
    token: ownerToken,
    body: {
      recipientEmail: `revoke-${runId}@olivetrack.es`,
      initialGrants: { propertyGrants: [{ propertyId: property.id }] },
    },
  });
  assert.equal(throwawayInvite.status, 201, JSON.stringify(throwawayInvite.body));
  const revokeInvite = await api(
    `/workspace/${createdWorkspaceId}/invitations/${throwawayInvite.body.id}`,
    { method: "DELETE", token: ownerToken },
  );
  assert.equal(revokeInvite.status, 200);
  assert.equal(revokeInvite.body.invitationStatus, "revoked");

  const invite = await api(`/workspace/${createdWorkspaceId}/invitations`, {
    method: "POST",
    token: ownerToken,
    body: {
      recipientEmail: managerEmail,
      initialGrants: {
        propertyGrants: [{ propertyId: property.id }],
        workerIds: [worker.id],
      },
    },
  });
  assert.equal(invite.status, 201, JSON.stringify(invite.body));
  assert.ok(invite.body.devToken);

  const accepted = await api("/workspace/invitations/accept", {
    method: "POST",
    body: {
      token: invite.body.devToken,
      name: "Smoke Manager",
      password: managerPassword,
      deviceLabel: "smoke-mgr",
    },
  });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.body));
  const managerUserId = accepted.body.user.id;
  createdUserIds.push(managerUserId);
  const managerMembershipId = accepted.body.membershipId;
  const managerToken = accepted.body.sessionToken;
  assert.equal(accepted.body.memberships[0].workspaceRole, "manager");
  assert.ok(
    accepted.body.memberships[0].propertyGrants[0].operationCodes.includes(
      "document.insurance.consult",
    ),
  );
  assert.deepEqual(accepted.body.memberships[0].availableWorkerIds, [worker.id]);

  const replayInvite = await api("/workspace/invitations/accept", {
    method: "POST",
    body: {
      token: invite.body.devToken,
      name: "Replay",
      password: managerPassword,
    },
  });
  assert.equal(replayInvite.status, 409);

  const mgrOwnerRoute = await api(`/workspace/${createdWorkspaceId}/memberships`, {
    token: managerToken,
  });
  assert.equal(mgrOwnerRoute.status, 403);
  step("invitation create/revoke/accept, replay 409, and manager owner-route 403");

  // 8. AccessGrant constraints & WorkerAvailability toggles
  const dropInsurance = await api(
    `/workspace/${createdWorkspaceId}/memberships/${managerMembershipId}/properties/${property.id}/grants`,
    {
      method: "PUT",
      token: ownerToken,
      body: { operationCodes: ["property.consult"] },
    },
  );
  assert.equal(dropInsurance.status, 400);

  const partialFin = await api(
    `/workspace/${createdWorkspaceId}/memberships/${managerMembershipId}/properties/${property.id}/grants`,
    {
      method: "PUT",
      token: ownerToken,
      body: {
        operationCodes: ["document.insurance.consult", "indicator.financial.consult"],
      },
    },
  );
  assert.equal(partialFin.status, 400);

  const pairedFin = await api(
    `/workspace/${createdWorkspaceId}/memberships/${managerMembershipId}/properties/${property.id}/grants`,
    {
      method: "PUT",
      token: ownerToken,
      body: {
        operationCodes: [
          "property.consult",
          "document.insurance.consult",
          "indicator.financial.consult",
          "ticket.full.consult",
          "source_attachment.consult",
        ],
      },
    },
  );
  assert.equal(pairedFin.status, 200, JSON.stringify(pairedFin.body));

  const rmWorker = await api(
    `/workspace/${createdWorkspaceId}/memberships/${managerMembershipId}/workers/${worker.id}`,
    { method: "DELETE", token: ownerToken },
  );
  assert.equal(rmWorker.status, 200);

  const addWorker = await api(
    `/workspace/${createdWorkspaceId}/memberships/${managerMembershipId}/workers/${worker.id}`,
    { method: "PUT", token: ownerToken },
  );
  assert.equal(addWorker.status, 200);
  step("mandatory insurance lock, paired financial grants, and worker availability");

  // 9. Membership revocation preserves User & audit FK
  const revoked = await api(
    `/workspace/${createdWorkspaceId}/memberships/${managerMembershipId}/revoke`,
    { method: "POST", token: ownerToken },
  );
  assert.equal(revoked.status, 200, JSON.stringify(revoked.body));
  assert.equal(revoked.body.accessStatus, "revoked");
  assert.ok(revoked.body.revokedAt);

  const mgrMeAfterRevoke = await api("/auth/me", { token: managerToken });
  assert.equal(mgrMeAfterRevoke.status, 200);
  assert.equal(mgrMeAfterRevoke.body.memberships.length, 0);

  const stillExistsUser = await prisma.user.findUnique({ where: { id: managerUserId } });
  assert.ok(stillExistsUser);
  const stillHasAuthor = await prisma.property.findUnique({ where: { id: property.id } });
  assert.equal(stillHasAuthor.createdByUserId, ownerId);
  step("membership revocation keeps User and createdByUserId intact");

  // 10. BR-002 passive read vs. revalidation & clock rollback
  const initialOfflineExpiry = activated.body.sessionValidation.offlineExpiresAt;
  const meCheck = await api("/auth/me", { token: ownerToken });
  assert.equal(meCheck.status, 200);
  assert.equal(meCheck.body.sessionValidation.offlineExpiresAt, initialOfflineExpiry);

  await new Promise((r) => setTimeout(r, 50));
  const rollback = await api("/auth/revalidate", {
    method: "POST",
    token: ownerToken,
    body: { clientTime: "2020-01-01T00:00:00.000Z" },
  });
  assert.equal(rollback.status, 200, JSON.stringify(rollback.body));
  assert.equal(rollback.body.clockRollbackDetected, true);
  assert.ok(
    new Date(rollback.body.sessionValidation.offlineExpiresAt) >
      new Date(initialOfflineExpiry),
  );

  const normalReval = await api("/auth/revalidate", {
    method: "POST",
    token: ownerToken,
    body: { clientTime: new Date().toISOString() },
  });
  assert.equal(normalReval.status, 200);
  assert.equal(normalReval.body.clockRollbackDetected, false);
  step("BR-002 passive read preservation, revalidation, and clock-rollback detection");

  // 11. Password update revokes other sessions; password reset revokes all; logout revokes current
  const ownerLogin2 = await api("/auth/login", {
    method: "POST",
    body: {
      email: ownerEmail.toUpperCase(),
      password: ownerPassword,
      deviceLabel: "second-device",
    },
  });
  assert.equal(ownerLogin2.status, 200, JSON.stringify(ownerLogin2.body));
  const ownerToken2 = ownerLogin2.body.sessionToken;

  const pwUpdate = await api("/auth/password", {
    method: "PATCH",
    token: ownerToken,
    body: { currentPassword: ownerPassword, newPassword: ownerPassword2 },
  });
  assert.equal(pwUpdate.status, 200, JSON.stringify(pwUpdate.body));
  assert.equal((await api("/auth/me", { token: ownerToken2 })).status, 401);
  assert.equal((await api("/auth/me", { token: ownerToken })).status, 200);

  const resetReq = await api("/auth/password-reset/request", {
    method: "POST",
    body: { email: ownerEmail },
  });
  assert.equal(resetReq.status, 200);
  assert.ok(resetReq.body.devToken);

  const resetConfirm = await api("/auth/password-reset/confirm", {
    method: "POST",
    body: { token: resetReq.body.devToken, newPassword: ownerPassword3 },
  });
  assert.equal(resetConfirm.status, 200, JSON.stringify(resetConfirm.body));
  assert.equal((await api("/auth/me", { token: ownerToken })).status, 401);

  const ownerLogin3 = await api("/auth/login", {
    method: "POST",
    body: { email: ownerEmail, password: ownerPassword3 },
  });
  assert.equal(ownerLogin3.status, 200, JSON.stringify(ownerLogin3.body));
  ownerToken = ownerLogin3.body.sessionToken;

  const logout = await api("/auth/logout", { method: "POST", token: ownerToken });
  assert.equal(logout.status, 200);
  assert.equal((await api("/auth/me", { token: ownerToken })).status, 401);
  step("password update, password reset, and logout session revocation");

  console.log("\nAll 11 P4.1 live smoke checks passed!");
} finally {
  if (adminSessionToken) {
    await api("/auth/logout", { method: "POST", token: adminSessionToken }).catch(
      () => {},
    );
  }
  if (createdUserIds.length > 0) {
    await prisma.authSession.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.authChallenge.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.userCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
  }
  if (createdWorkspaceId) {
    await prisma.managerInvitationToken.deleteMany({
      where: { workspaceId: createdWorkspaceId },
    });
    await prisma.managerInvitation.deleteMany({
      where: { workspaceId: createdWorkspaceId },
    });
    await prisma.accessGrant.deleteMany({ where: { workspaceId: createdWorkspaceId } });
    await prisma.workerAvailability.deleteMany({
      where: { workspaceId: createdWorkspaceId },
    });
    await prisma.worker.deleteMany({ where: { workspaceId: createdWorkspaceId } });
    await prisma.property.deleteMany({ where: { workspaceId: createdWorkspaceId } });
    await prisma.workspaceMembership.deleteMany({
      where: { workspaceId: createdWorkspaceId },
    });
    await prisma.workspace.deleteMany({ where: { id: createdWorkspaceId } });
  }
  if (createdUserIds.length > 0) {
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  }
  await prisma.$disconnect();
}