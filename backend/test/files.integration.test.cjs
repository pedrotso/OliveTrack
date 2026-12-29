const assert = require("node:assert/strict");
const { createHash, randomBytes, randomUUID } = require("node:crypto");
const { mkdtemp, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { after, before, test } = require("node:test");

const id = {};
for (const name of [
  "workspace", "otherWorkspace", "propertyA", "propertyB", "worker", "campaign", "delivery",
  "ticket", "analysis", "valuation", "document",
]) id[name] = randomUUID();

const people = {};
let app, prisma, base, root;

const pdf = (text) => Buffer.from(`%PDF-1.7\n${text}`);

async function call(person, path, options = {}, workspace = id.workspace) {
  return fetch(`${base}/api/workspace/${workspace}/files${path}`, {
    ...options,
    headers: person ? { authorization: `Bearer ${people[person].token}` } : {},
  });
}

function upload(person, content, uploadId, workspace) {
  const form = new FormData();
  if (uploadId) form.append("uploadId", uploadId);
  form.append("file", new Blob([content]), "talão.pdf");
  return call(person, "", { method: "POST", body: form }, workspace);
}

async function uploaded(person, text) {
  const response = await upload(person, pdf(text));
  assert.equal(response.status, 201);
  return (await response.json()).storedFileId;
}

const status = async (person, fileId, workspace) => (await call(person, `/${fileId}`, {}, workspace)).status;

const grant = (person, operationCode, propertyId) =>
  prisma.accessGrant.create({
    data: { workspaceId: id.workspace, membershipId: people[person].membershipId, operationCode, propertyId },
  });

async function addPerson(name, workspaceId, workspaceRole) {
  const token = randomBytes(32).toString("base64url");
  const user = await prisma.user.create({
    data: {
      name,
      normalisedEmail: `${name.toLowerCase()}-${randomUUID()}@example.test`,
      accountStatus: "active",
      emailVerifiedAt: new Date(),
    },
  });
  const later = new Date(Date.now() + 3_600_000);
  await prisma.authSession.create({
    data: {
      userId: user.id,
      tokenHash: createHash("sha256").update(token).digest("hex"),
      offlineExpiresAt: later,
      expiresAt: later,
    },
  });
  const membership = await prisma.workspaceMembership.create({
    data: { workspaceId, userId: user.id, workspaceRole, accessStatus: "active" },
  });
  people[name] = { token, userId: user.id, membershipId: membership.id };
}

before(async () => {
  assert.ok(process.env.TEST_DATABASE_URL, "Set TEST_DATABASE_URL to a disposable PostgreSQL database with migrations applied.");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  root = await mkdtemp(join(tmpdir(), "olivetrack-it-"));
  process.env.FILE_STORAGE_DRIVER = "local";
  process.env.FILE_STORAGE_DIR = root;

  const { NestFactory } = require("@nestjs/core");
  const { AppModule } = require("../dist/app.module.js");
  const { PrismaService } = require("../dist/prisma/prisma.service.js");
  app = await NestFactory.create(AppModule, { abortOnError: false, logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
  prisma = app.get(PrismaService);

  const workspaceId = id.workspace;
  await prisma.workspace.createMany({
    data: [workspaceId, id.otherWorkspace].map((workspace) => ({
      id: workspace, name: "Synthetic farm", businessTimezone: "Europe/Lisbon", status: "active",
    })),
  });
  await addPerson("Owner", workspaceId, "owner");
  await addPerson("Manager", workspaceId, "manager");
  await addPerson("Outsider", id.otherWorkspace, "owner");

  // One delivery with olives from two properties, so its files disclose both.
  await prisma.$transaction([
    prisma.$executeRaw`INSERT INTO property (id, workspace_id, name, textual_location) VALUES
      (${id.propertyA}::uuid, ${workspaceId}::uuid, 'A', 'x'), (${id.propertyB}::uuid, ${workspaceId}::uuid, 'B', 'x')`,
    prisma.$executeRaw`INSERT INTO worker (id, workspace_id, full_name, telephone, official_id_type, official_id_country, official_id_number)
      VALUES (${id.worker}::uuid, ${workspaceId}::uuid, 'Synthetic worker', '000', 'dni', 'ES', ${id.worker})`,
    prisma.$executeRaw`INSERT INTO harvest_campaign (id, workspace_id, name, planned_start_date)
      VALUES (${id.campaign}::uuid, ${workspaceId}::uuid, 'Main', DATE '2026-12-01')`,
    prisma.$executeRaw`INSERT INTO campaign_coverage (workspace_id, campaign_id, property_id, parcel_id) VALUES
      (${workspaceId}::uuid, ${id.campaign}::uuid, ${id.propertyA}::uuid, NULL),
      (${workspaceId}::uuid, ${id.campaign}::uuid, ${id.propertyB}::uuid, NULL)`,
    prisma.$executeRaw`INSERT INTO delivery (id, workspace_id, campaign_id, destination_name)
      VALUES (${id.delivery}::uuid, ${workspaceId}::uuid, ${id.campaign}::uuid, 'Mill')`,
    prisma.$executeRaw`INSERT INTO transport_record (workspace_id, delivery_id, driver_worker_id, vehicle_reference)
      VALUES (${workspaceId}::uuid, ${id.delivery}::uuid, ${id.worker}::uuid, 'T1')`,
    prisma.$executeRaw`INSERT INTO olive_batch (workspace_id, delivery_id, property_id, parcel_id, collection_origin) VALUES
      (${workspaceId}::uuid, ${id.delivery}::uuid, ${id.propertyA}::uuid, NULL, 'x'),
      (${workspaceId}::uuid, ${id.delivery}::uuid, ${id.propertyB}::uuid, NULL, 'x')`,
    prisma.$executeRaw`INSERT INTO weighing_ticket (id, workspace_id, delivery_id)
      VALUES (${id.ticket}::uuid, ${workspaceId}::uuid, ${id.delivery}::uuid)`,
    prisma.$executeRaw`INSERT INTO yield_analysis (id, workspace_id, delivery_id, yield_percentage)
      VALUES (${id.analysis}::uuid, ${workspaceId}::uuid, ${id.delivery}::uuid, 20)`,
    prisma.$executeRaw`INSERT INTO ticket_valuation (id, workspace_id, ticket_id, amount, currency, valuation_status)
      VALUES (${id.valuation}::uuid, ${workspaceId}::uuid, ${id.ticket}::uuid, 10, 'EUR', 'provisional')`,
    prisma.$executeRaw`INSERT INTO document (id, workspace_id, worker_id, title, document_category)
      VALUES (${id.document}::uuid, ${workspaceId}::uuid, ${id.worker}::uuid, 'Contract', 'contract')`,
  ]);
});

after(async () => {
  await app?.close();
  if (root) await rm(root, { recursive: true, force: true });
});

test("keeps the file in stored_file and returns the same bytes to the owner", async () => {
  const content = pdf("owner");
  const response = await upload("Owner", content);
  assert.equal(response.status, 201);
  const { storedFileId } = await response.json();

  const row = await prisma.storedFile.findUniqueOrThrow({ where: { id: storedFileId } });
  assert.equal(row.createdByUserId, people.Owner.userId);
  assert.equal(row.originalFilename, "talão.pdf");
  assert.equal(row.contentHash, createHash("sha256").update(content).digest("hex"));
  assert.ok(row.availableAt);

  const download = await call("Owner", `/${storedFileId}`);
  assert.equal(download.status, 200);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), content);

  await writeFile(join(root, row.storageKey), pdf("ownes"));
  assert.equal(await status("Owner", storedFileId), 404, "a corrupted file is not served");
});

test("creates one file when the same upload is repeated, even at the same time", async () => {
  const uploadId = randomUUID();
  const results = await Promise.all([1, 2, 3, 4].map(() => upload("Owner", pdf("retry"), uploadId)));
  // A request that loses the race may be told to try again; it must never create a second file.
  for (const { status: code } of results) assert.ok([201, 409, 503].includes(code), `unexpected ${code}`);
  assert.ok(results.some(({ status: code }) => code === 201));

  assert.equal((await upload("Owner", pdf("retry"), uploadId)).status, 201);
  assert.equal((await upload("Owner", pdf("other"), uploadId)).status, 409);
  assert.equal((await upload("Outsider", pdf("retry"), uploadId, id.otherWorkspace)).status, 409);
  assert.equal(await prisma.storedFile.count({ where: { id: uploadId } }), 1);
  assert.equal(await status("Owner", uploadId), 200);
});

test("refuses requests without a session or from another workspace", async () => {
  const fileId = await uploaded("Owner", "private");
  assert.equal((await upload(null, pdf("x"))).status, 401);
  assert.equal(await status(null, fileId), 401);
  assert.equal((await upload("Outsider", pdf("x"))).status, 403);
  assert.equal(await status("Outsider", fileId), 403);
  assert.equal(await status("Outsider", fileId, id.otherWorkspace), 404);
});

test("applies the manager's grants to uploads and to every kind of linked file", async () => {
  assert.equal((await upload("Manager", pdf("x"))).status, 403, "no upload grant");
  await grant("Manager", "weighing.record", id.propertyA);

  const own = await uploaded("Manager", "own");
  const ownersFile = await uploaded("Owner", "not linked");
  assert.equal(await status("Manager", own), 200, "own file that is not linked yet");
  assert.equal(await status("Manager", ownersFile), 404, "someone else's file that is not linked");

  const linked = { ticketId: own, analysisId: await uploaded("Manager", "a"), valuationId: await uploaded("Manager", "v") };
  const targets = { ticketId: id.ticket, analysisId: id.analysis, valuationId: id.valuation };
  for (const [target, storedFileId] of Object.entries(linked)) {
    await prisma.sourceAttachment.create({ data: { workspaceId: id.workspace, storedFileId, [target]: targets[target] } });
  }
  const statuses = () => Promise.all(Object.values(linked).map((fileId) => status("Manager", fileId)));

  assert.deepEqual(await statuses(), [404, 404, 404], "evidence needs the consult grant, even for its sender");
  await grant("Manager", "source_attachment.consult", id.propertyA);
  assert.deepEqual(await statuses(), [404, 404, 404], "the delivery also discloses property B");
  await grant("Manager", "source_attachment.consult", id.propertyB);
  assert.deepEqual(await statuses(), [200, 200, 200]);

  const contract = await uploaded("Manager", "contract");
  await prisma.documentVersion.create({
    data: {
      workspaceId: id.workspace, documentId: id.document, workerId: id.worker, versionNumber: 1,
      sourceFileId: contract, originKind: "uploaded",
    },
  });
  assert.equal(await status("Manager", contract), 404, "worker documents are served by the document routes");
  assert.equal(await status("Owner", contract), 200);

  await prisma.workspaceMembership.update({
    where: { id: people.Manager.membershipId },
    data: { accessStatus: "revoked", revokedAt: new Date() },
  });
  assert.equal(await status("Manager", own), 403, "revoked managers lose access immediately");
});
