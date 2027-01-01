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

const edit = (entityId, baseRevision, payload, extra = {}) =>
  operation({ entityId, operationKind: "update", baseRevision, payload, ...extra });

const target = operation();
await push(target);
const [changed] = await push(edit(target.entityId, 1, { notes: "first edit" }));
assert.equal(changed.resultRevision, 2, JSON.stringify(changed));
step("updates a worker");

const stale = edit(target.entityId, 1, { notes: "second edit" });
const [conflict] = await push(stale);
assert.equal(conflict.errorCode, "REVISION_CONFLICT", JSON.stringify(conflict));
assert.equal(conflict.acceptedSnapshot.notes, "first edit");
assert.equal((await push(stale))[0].acceptedSnapshot.notes, "first edit");
step("a stale edit is a conflict and does not overwrite");

const offline = operation();
const followUp = edit(offline.entityId, null, { notes: "edited before sync" }, { dependsOn: [offline.operationId] });
const chain = await push(offline, followUp);
assert.deepEqual(chain.map((item) => item.resultRevision), [1, 2], JSON.stringify(chain));
step("edits a record created offline");

const [misspelled] = await push(edit(target.entityId, 2, { phone: "900000000" }));
assert.equal(misspelled.errorCode, "INVALID_PAYLOAD", JSON.stringify(misspelled));
step("unknown fields are rejected");

const [invalid] = await push(operation({ payload: { ...worker, fullName: "" } }));
assert.equal(invalid.errorCode, "INVALID_PAYLOAD", JSON.stringify(invalid));
step("invalid data is rejected");
