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

  // 2. Owner self-registration (invalid timezone -> 400, valid -> 201, duplicate -> 409)
  const badTz = await api("/auth/register", {
    method: "POST",
    body: {
      name: "Smoke Owner",
      email: ownerEmail,
      password: ownerPassword,
      workspaceName: `Finca Smoke ${runId}`,
      businessTimezone: "Mars/Olympus",
    },
  });
  assert.equal(badTz.status, 400);

  const registered = await api("/auth/register", {
    method: "POST",
    body: {
      name: "Smoke Owner",
      email: ownerEmail.toUpperCase(),
      password: ownerPassword,
      workspaceName: `Finca Smoke ${runId}`,
      businessTimezone: "Europe/Madrid",
    },
  });
  assert.equal(registered.status, 201, JSON.stringify(registered.body));
  assert.ok(
    registered.body.devToken,
    "Missing devToken. Set AUTH_DEV_EXPOSE_TOKENS=true in backend/.env.",
  );
  const ownerRow = await prisma.user.findUnique({
    where: { normalisedEmail: ownerEmail },
    include: { workspaceMemberships: true },
  });
  const ownerId = ownerRow.id;
  createdUserIds.push(ownerId);
  createdWorkspaceId = ownerRow.workspaceMemberships[0].workspaceId;

  // Registering again replaces the pending registration and answers the same way.
  const again = await api("/auth/register", {
    method: "POST",
    body: {
      name: "Smoke Owner",
      email: ownerEmail,
      password: ownerPassword,
      workspaceName: `Finca Smoke ${runId}`,
      businessTimezone: "Europe/Madrid",
    },
  });
  assert.equal(again.status, 201, JSON.stringify(again.body));
  assert.equal(again.body.message, registered.body.message);
  assert.equal(await prisma.user.count({ where: { normalisedEmail: ownerEmail } }), 1);
  const firstVerificationToken = again.body.devToken;
  step("owner self-registration, email normalisation, timezone check, and single account per email");

  // 3. Resend verification invalidates old token; verify activates existing owner/workspace
  const resent = await api("/auth/verify-email/resend", {
    method: "POST",
    body: { email: ownerEmail },
  });
  assert.equal(resent.status, 200, JSON.stringify(resent.body));
  const freshVerificationToken = resent.body.devToken;
  assert.ok(freshVerificationToken && freshVerificationToken !== firstVerificationToken);

  const staleVerify = await api("/auth/verify-email", {
    method: "POST",
    body: { token: firstVerificationToken, password: ownerPassword },
  });
  assert.equal(staleVerify.status, 401);

  const wrongPassword = await api("/auth/verify-email", {
    method: "POST",
    body: { token: freshVerificationToken, password: "not-the-password" },
  });
  assert.equal(wrongPassword.status, 401);

  const verified = await api("/auth/verify-email", {
    method: "POST",
    body: {
      token: freshVerificationToken,
      password: ownerPassword,
      deviceLabel: "smoke-owner",
    },
  });
  assert.equal(verified.status, 200, JSON.stringify(verified.body));
  assert.equal(verified.body.user.id, ownerId);
  assert.equal(verified.body.user.accountStatus, "active");
  assert.equal(verified.body.memberships[0].workspaceId, createdWorkspaceId);
  assert.equal(verified.body.memberships[0].workspaceRole, "owner");
  let ownerToken = verified.body.sessionToken;
  step("resend verification invalidates old token and verifies existing owner/workspace");

  // 4. technical_administrator remains denied from operational workspaces
  const adminLogin = await api("/auth/login", {
    method: "POST",
    body: { email: adminEmail, password: adminPassword, deviceLabel: "smoke-admin" },
  });
  assert.equal(adminLogin.status, 200, JSON.stringify(adminLogin.body));
  assert.equal(adminLogin.body.user.systemRole, "technical_administrator");
  adminSessionToken = adminLogin.body.sessionToken;

  const adminBlocked = await api(`/workspace/${createdWorkspaceId}/memberships`, {
    token: adminSessionToken,
  });
  assert.equal(adminBlocked.status, 403);
  step("technical_administrator denied from operational workspaces");

  // 5. Seed Property and Worker directly in Postgres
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

  // 6. Create & revoke a throwaway invite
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
  step("throwaway invitation create and revoke");

  // 7. Duplicate invites (#1 cancelled by #2), resend rotates token, accept #2, replay 409
  const invite1 = await api(`/workspace/${createdWorkspaceId}/invitations`, {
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
  assert.equal(invite1.status, 201, JSON.stringify(invite1.body));
  assert.ok(invite1.body.devToken);

  const invite2 = await api(`/workspace/${createdWorkspaceId}/invitations`, {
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
  assert.equal(invite2.status, 201, JSON.stringify(invite2.body));
  assert.ok(invite2.body.devToken);

  const inviteList = await api(`/workspace/${createdWorkspaceId}/invitations`, {
    token: ownerToken,
  });
  assert.equal(inviteList.status, 200);
  assert.equal(
    inviteList.body.find((i) => i.id === invite1.body.id)?.invitationStatus,
    "revoked",
  );
  assert.equal(
    inviteList.body.find((i) => i.id === invite2.body.id)?.invitationStatus,
    "pending",
  );

  const resendInvite2 = await api(
    `/workspace/${createdWorkspaceId}/invitations/${invite2.body.id}/resend`,
    { method: "POST", token: ownerToken },
  );
  assert.equal(resendInvite2.status, 200, JSON.stringify(resendInvite2.body));
  assert.ok(
    resendInvite2.body.devToken &&
      resendInvite2.body.devToken !== invite2.body.devToken,
  );

  const staleInvite2 = await api("/workspace/invitations/accept", {
    method: "POST",
    body: {
      token: invite2.body.devToken,
      name: "Stale",
      password: managerPassword,
    },
  });
  assert.equal(staleInvite2.status, 401);

  const accepted = await api("/workspace/invitations/accept", {
    method: "POST",
    body: {
      token: resendInvite2.body.devToken,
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
      token: resendInvite2.body.devToken,
      name: "Replay",
      password: managerPassword,
    },
  });
  assert.equal(replayInvite.status, 409);

  const mgrOwnerRoute = await api(`/workspace/${createdWorkspaceId}/memberships`, {
    token: managerToken,
  });
  assert.equal(mgrOwnerRoute.status, 403);
  step("duplicate invite cancellation, resend token rotation, accept, replay 409, and manager 403");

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

  // 9. Membership revocation cancels any leftover pending invite & preserves User/audit FK
  // Flip invite #1 back to pending directly in DB to prove revokeMembership itself cancels it.
  await prisma.managerInvitation.update({
    where: { id: invite1.body.id },
    data: { invitationStatus: "pending" },
  });

  const revoked = await api(
    `/workspace/${createdWorkspaceId}/memberships/${managerMembershipId}/revoke`,
    { method: "POST", token: ownerToken },
  );
  assert.equal(revoked.status, 200, JSON.stringify(revoked.body));
  assert.equal(revoked.body.accessStatus, "revoked");
  assert.ok(revoked.body.revokedAt);

  const invite1AfterRevoke = await prisma.managerInvitation.findUnique({
    where: { id: invite1.body.id },
    select: { invitationStatus: true },
  });
  assert.equal(invite1AfterRevoke?.invitationStatus, "revoked");

  const bypassAttempt = await api("/workspace/invitations/accept", {
    method: "POST",
    token: managerToken,
    body: { token: invite1.body.devToken },
  });
  assert.equal(bypassAttempt.status, 403);

  const mgrMeAfterRevoke = await api("/auth/me", { token: managerToken });
  assert.equal(mgrMeAfterRevoke.status, 200);
  assert.equal(mgrMeAfterRevoke.body.memberships.length, 0);

  const stillExistsUser = await prisma.user.findUnique({ where: { id: managerUserId } });
  assert.ok(stillExistsUser);
  const stillHasAuthor = await prisma.property.findUnique({ where: { id: property.id } });
  assert.equal(stillHasAuthor.createdByUserId, ownerId);
  step("revocation cancels pending invites, blocks stale invite reuse (403), and keeps audit FKs");

  // 10. BR-002 passive read vs. revalidation & clock rollback
  const initialOfflineExpiry = verified.body.sessionValidation.offlineExpiresAt;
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