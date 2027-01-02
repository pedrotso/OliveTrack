// Needs the API running with AUTH_DEV_EXPOSE_TOKENS=true.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const BASE = process.env.API_URL ?? "http://localhost:3001/api";
const post = async (path, body, token) => {
  const response = await fetch(BASE + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};
const step = (name) => console.log(`  OK  ${name}`);

const email = `sync-${Date.now()}@example.es`;
const password = "SmokePassword123";
const registered = await post("/auth/register", {
  name: "Sync", email, password, workspaceName: "Sync", businessTimezone: "Europe/Madrid",
});
const verified = await post("/auth/verify-email", { token: registered.body.devToken, password });
assert.equal(verified.status, 200, JSON.stringify(verified.body));
const token = verified.body.sessionToken;
const url = `/workspace/${verified.body.memberships[0].workspaceId}/sync/push`;

const worker = {
  fullName: "Ana Field", telephone: "912345678", officialIdType: "dni", officialIdCountry: "PT",
  officialIdNumber: "00123", officialIdDescription: null, fiscalId: null,
  capabilityDescription: null, notes: null, canOperateMachinery: false,
};
const operation = (extra = {}) => ({
  operationId: randomUUID(),
  entityType: "worker",
  entityId: randomUUID(),
  operationKind: "create",
  baseRevision: null,
  dependsOn: [],
  recordedAt: new Date().toISOString(),
  payload: worker,
  ...extra,
});
const push = async (...operations) => {
  const result = await post(url, {
    clientVersion: "2026.12.1", payloadVersion: "2026-12-v1", deviceId: "smoke", operations,
  }, token);
  assert.equal(result.status, 200, JSON.stringify(result.body));
  return result.body.outcomes;
};

const first = operation();
const [accepted] = await push(first);
assert.equal(accepted.outcomeStatus, "accepted", JSON.stringify(accepted));
step("creates a worker");

assert.deepEqual((await push(first))[0], accepted);
step("resending gives the same answer");

const [reused] = await push({ ...first, payload: { ...worker, fullName: "Someone else" } });
assert.equal(reused.errorCode, "OPERATION_ID_REUSED");
step("an id reused with other content is refused");

const [sameEntity] = await push(operation({ entityId: first.entityId }));
assert.equal(sameEntity.outcomeStatus, "conflict", JSON.stringify(sameEntity));
step("creating an existing record is a conflict");

const parent = operation();
const child = operation({ dependsOn: [parent.operationId] });
const [waiting] = await push(child);
assert.equal(waiting.errorCode, "DEPENDENCY_NOT_ACCEPTED");
const both = await push(child, parent);
assert.deepEqual(both.map((item) => item.outcomeStatus), ["accepted", "accepted"], JSON.stringify(both));
step("applies dependencies first");

const twin = operation();
const raced = await Promise.all([push(twin), push(twin)]);
assert.deepEqual(raced.map(([item]) => item.outcomeStatus), ["accepted", "accepted"], JSON.stringify(raced));
step("two simultaneous retries apply once");

const [invalid] = await push(operation({ payload: { ...worker, fullName: "" } }));
assert.equal(invalid.errorCode, "INVALID_PAYLOAD", JSON.stringify(invalid));
step("invalid data is rejected");

const pull = async (sinceCursor, limit = 500) => {
  const query = new URLSearchParams({
    sinceCursor, limit, clientVersion: "2026.12.1", payloadVersion: "2026-12-v1", deviceId: "smoke",
  });
  const response = await fetch(`${BASE}${url.replace("push", "pull")}?${query}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(response.status, 200, await response.clone().text());
  return response.json();
};

const target = first;
const all = await pull("0");
assert.ok(all.changes.some((change) => change.entityId === target.entityId), JSON.stringify(all));
step("pull returns accepted workers");

assert.deepEqual((await pull(all.nextCursor)).changes, []);
step("nothing new after the cursor");

const later = operation();
await push(later);
assert.deepEqual((await pull(all.nextCursor)).changes.map((change) => change.entityId), [later.entityId]);
step("only later changes are returned");

let cursor = "0";
const ids = new Set();
for (;;) {
  const page = await pull(cursor, 2);
  page.changes.forEach((change) => ids.add(change.entityId));
  if (page.nextCursor === cursor) break;
  cursor = page.nextCursor;
}
assert.equal(ids.size, (await pull("0")).changes.length);
step("paging loses nothing");

assert.equal((await pull("999999999")).requiresFullRefresh, true);
step("an unknown cursor asks for a full refresh");

const get = async (path) => {
  const response = await fetch(BASE + path, { headers: { authorization: `Bearer ${token}` } });
  return { status: response.status, body: await response.json() };
};
const statusUrl = (id) => url.replace("push", `operations/${id}`);

const known = await get(statusUrl(first.operationId));
assert.equal(known.body.outcome?.outcomeStatus, "accepted", JSON.stringify(known.body));
assert.equal((await get(statusUrl(randomUUID()))).body.known, false);
step("the status of an operation can be checked before resending");

const envelope = { clientVersion: "2026.12.1", payloadVersion: "2026-11-v1", deviceId: "smoke", operations: [operation()] };
assert.equal((await post(url, envelope, token)).body.outcomes[0].outcomeStatus, "accepted");
step("the previous payload version is still accepted");

const old = await post(url, { ...envelope, clientVersion: "2026.1.1", operations: [operation()] }, token);
assert.equal(old.status, 400);
assert.equal(old.body.code, "UNSUPPORTED_CLIENT_VERSION", JSON.stringify(old.body));
step("an unsupported app version is refused");

// Campaign start and daily planning. The campaign itself is created online.
{
  const workspace = verified.body.memberships[0].workspaceId;
  const base = url.replace("/sync/push", "");
  const auth = { "content-type": "application/json", authorization: `Bearer ${token}` };
  const call = async (method, path, body) => {
    const response = await fetch(BASE + path, { method, headers: auth, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  const property = await call("POST", `${base}/properties`, { name: "North", textualLocation: "Coimbra" });
  assert.equal(property.status, 201, JSON.stringify(property.body));
  const campaign = await call("POST", `${base}/campaigns`, {
    name: "2027", plannedStartDate: "2027-01-10",
    coverage: [{ propertyId: property.body.id, parcelId: null }],
  });
  assert.equal(campaign.status, 201, JSON.stringify(campaign.body));

  const start = (baseRevision) => operation({
    entityType: "harvest_campaign", entityId: campaign.body.id, operationKind: "update",
    baseRevision, payload: { actualStartDate: "2027-01-10" },
  });
  const [started] = await push(start(1));
  assert.equal(started.resultRevision, 2, JSON.stringify(started));
  step("starts a campaign");

  const [twice] = await push(start(1));
  assert.equal(twice.outcomeStatus, "conflict", JSON.stringify(twice));
  assert.equal(twice.acceptedSnapshot.lifecycleStatus, "in_progress");
  step("a stale start is a conflict and shows the accepted campaign");

  const other = await call("POST", `${base}/campaigns`, {
    name: "Overlap", plannedStartDate: "2027-01-10",
    coverage: [{ propertyId: property.body.id, parcelId: null }],
  });
  const overlap = { ...start(1), entityId: other.body.id };
  const [blocked] = await push(overlap);
  assert.equal(blocked.errorCode, "AREA_IN_USE", JSON.stringify(blocked));
  step("a second campaign cannot start on the same area");

  const assignments = [{
    workerId: target.entityId, propertyId: property.body.id, parcelId: null, periods: [], breaks: [],
  }];
  const planned = operation({
    entityType: "work_plan",
    payload: { campaignId: campaign.body.id, workDate: "2027-01-11", assignments },
  });
  const [saved] = await push(planned);
  assert.equal(saved.resultRevision, 1, JSON.stringify(saved));
  assert.equal((await call("GET", `${base}/plans/${planned.entityId}`)).status, 200);
  step("saves a daily plan under the id chosen by the device");

  const change = (baseRevision) => ({ ...planned, operationId: randomUUID(), operationKind: "update", baseRevision });
  assert.equal((await push(change(1)))[0].resultRevision, 2);
  assert.equal((await push(change(1)))[0].outcomeStatus, "conflict");
  step("a stale plan change is a conflict");

  const types = new Set((await pull("0")).changes.map((item) => item.entityType));
  assert.deepEqual([...types].sort(), ["harvest_campaign", "work_plan", "worker"]);
  step("pull returns campaigns and plans");

  const [edit] = await push(operation({ entityId: target.entityId, operationKind: "update", baseRevision: 1 }));
  assert.equal(edit.errorCode, "UNSUPPORTED_OPERATION", JSON.stringify(edit));
  step("editing a worker offline is refused");
}

// A manager is invited, does work offline, is revoked, and hands the work over.
const workspaceId = verified.body.memberships[0].workspaceId;
const root = url.replace("/sync/push", "");
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient();
const property = await db.property.create({ data: { workspaceId, name: "P", textualLocation: "x" } });
const managerEmail = `m-${email}`;
const invitation = await post(`${root}/invitations`, {
  recipientEmail: managerEmail, initialGrants: { propertyGrants: [{ propertyId: property.id }] },
}, token);
const joined = await post("/workspace/invitations/accept", { token: invitation.body.devToken, name: "M", password });
assert.ok(joined.body.sessionToken, JSON.stringify(joined.body));
const envelopeFor = (...operations) => ({ clientVersion: "2026.12.1", payloadVersion: "2026-12-v1", deviceId: "m", operations });
const proposal = operation();
const unwanted = operation();

const early = await post(`${root}/sync/recovery`, envelopeFor(proposal), joined.body.sessionToken);
assert.equal(early.status, 403);
step("an active manager cannot use recovery");

const revoked = await post(`${root}/memberships/${joined.body.membershipId}/revoke`, {}, token);
assert.ok(revoked.status < 300, JSON.stringify(revoked.body));
const again = await post("/auth/login", { email: managerEmail, password });
assert.equal(again.status, 200, JSON.stringify(again.body));
const managerToken = again.body.sessionToken;

assert.equal((await post(url, envelopeFor(proposal), managerToken)).status, 403);
const submitted = await post(`${root}/sync/recovery`, envelopeFor(proposal, unwanted), managerToken);
assert.deepEqual(submitted.body.proposals?.map((p) => p.status), ["pending", "pending"], JSON.stringify(submitted.body));
assert.equal(await db.worker.count({ where: { id: proposal.entityId } }), 0);
step("a revoked manager can hand work over but not apply it");

const asManager = await fetch(`${BASE}${root}/sync/recovery`, { headers: { authorization: `Bearer ${managerToken}` } });
assert.equal(asManager.status, 403);
step("a revoked manager cannot read the review list");

const pending = (await get(`${root}/sync/recovery`)).body;
const idOf = (op) => pending.find((item) => item.operation.operationId === op.operationId).id;
const yes = await post(`${root}/sync/recovery/${idOf(proposal)}/accept`, {}, token);
assert.equal(yes.body.reviewStatus, "accepted", JSON.stringify(yes.body));
const row = await db.syncOwnerReviewRecovery.findUnique({ where: { id: idOf(proposal) } });
assert.notEqual(row.originUserId, row.reviewerUserId);
assert.equal((await db.worker.findUnique({ where: { id: proposal.entityId } })).createdByUserId, row.originUserId);
step("the owner accepts, and both accounts are recorded");

const no = await post(`${root}/sync/recovery/${idOf(unwanted)}/reject`, {}, token);
assert.equal(no.body.reviewStatus, "rejected", JSON.stringify(no.body));
const after = await post(`${root}/sync/recovery`, envelopeFor(proposal, unwanted), managerToken);
assert.deepEqual(after.body.proposals.map((p) => p.status), ["accepted", "rejected"]);
assert.equal((await get(`${root}/sync/recovery`)).body.length, 0);
step("the device learns what the owner decided");
await db.$disconnect();
