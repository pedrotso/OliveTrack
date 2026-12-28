import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { UnauthorizedException, type ExecutionContext, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { AuthGuard } from "../modules/auth/auth.guards";
import { AccessPolicyGuard } from "../modules/workspace/access-policy.guard";
import { FileAccessService } from "./file-access.service";
import { FILE_STORE } from "./file-store";
import { FileIntakeService } from "./file-intake.service";
import { FileIntegrityService } from "./file-integrity.service";
import { FileRetrievalService } from "./file-retrieval.service";
import { MAX_UPLOAD_BYTES } from "./file-validation";
import { FilesController } from "./files.controller";
import { InMemoryStoredFileRepository } from "./in-memory-stored-file.repository";
import { LocalFileStore } from "./local-file-store";
import { STORED_FILE_REPOSITORY } from "./stored-file.repository";

const workspaceId = randomUUID();
const otherWorkspaceId = randomUUID();
const userId = randomUUID();
const otherUserId = randomUUID();
let root: string;
let store: LocalFileStore;
let repository: InMemoryStoredFileRepository;
let app: INestApplication;
let baseUrl: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "olivetrack-files-"));
  store = new LocalFileStore(root);
  repository = new InMemoryStoredFileRepository();
  // Stand-in for the P4.1 guards. The real guards and grants are covered by files.integration.test.cjs.
  const guard = {
    canActivate(context: ExecutionContext) {
      const request = context.switchToHttp().getRequest();
      const scope = request.headers["x-test-scope"];
      if (scope === "none") throw new UnauthorizedException();
      request.auth = { user: { id: scope === "granted" ? userId : otherUserId } };
      request.workspaceAccess = { workspaceId: scope === "granted" ? workspaceId : otherWorkspaceId };
      return true;
    },
  };
  const moduleRef = await Test.createTestingModule({
    controllers: [FilesController],
    providers: [
      { provide: FILE_STORE, useValue: store },
      { provide: STORED_FILE_REPOSITORY, useValue: repository },
      { provide: FileAccessService, useValue: { assertCanUpload: async () => undefined, canRead: async () => true } },
      FileIntegrityService,
      FileIntakeService,
      FileRetrievalService,
    ],
  })
    .overrideGuard(AuthGuard)
    .useValue(guard)
    .overrideGuard(AccessPolicyGuard)
    .useValue({ canActivate: () => true })
    .compile();

  app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  baseUrl = await app.getUrl();
});

afterAll(async () => {
  await app?.close();
  await rm(root, { recursive: true, force: true });
});

const pdf = (size: number) => {
  const content = Buffer.alloc(size, 0x20);
  Buffer.from("%PDF-1.7\n").copy(content);
  return content;
};

const upload = (content: Buffer, filename: string, scope = "granted", uploadId?: string) => {
  const form = new FormData();
  if (uploadId !== undefined) form.append("uploadId", uploadId);
  form.append("file", new Blob([new Uint8Array(content)], { type: "application/pdf" }), filename);
  return fetch(new URL(`/api/workspace/${workspaceId}/files`, baseUrl), { method: "POST", body: form, headers: { "x-test-scope": scope } });
};

const download = (id: string, scope = "granted") =>
  fetch(new URL(`/api/workspace/${workspaceId}/files/${id}`, baseUrl), { headers: { "x-test-scope": scope } });

const uploadOk = async (content: Buffer, filename: string) => {
  const response = await upload(content, filename);
  expect(response.status).toBe(201);
  return (await response.json()) as { storedFileId: string };
};

describe("POST /api/workspace/:workspaceId/files", () => {
  it("stores a valid PDF, records its metadata as available and hides the storage key", async () => {
    const content = pdf(2048);
    const response = await upload(content, "C:\\fakepath\\contrato.pdf");
    expect(response.status).toBe(201);

    const body = (await response.json()) as { storedFileId: string };
    expect(body).toEqual({
      storedFileId: expect.any(String),
      originalFilename: "contrato.pdf",
      mediaType: "application/pdf",
      byteSize: 2048,
      contentHash: createHash("sha256").update(content).digest("hex"),
    });
    expect(body).not.toHaveProperty("storageKey");

    const record = await repository.findById(workspaceId, body.storedFileId);
    expect(record).toMatchObject({
      workspaceId,
      createdByUserId: userId,
      storageKey: `ws/${workspaceId}/${body.storedFileId}`,
      storageStatus: "available",
    });
    expect(await store.read(record!.storageKey)).toEqual(content);
  });

  it("accepts a file of exactly 10,000,000 bytes", async () => {
    const response = await upload(pdf(MAX_UPLOAD_BYTES), "limite.pdf");
    expect(response.status).toBe(201);
  });

  it("rejects 10,000,001 bytes with 413", async () => {
    const response = await upload(pdf(MAX_UPLOAD_BYTES + 1), "grande.pdf");
    expect(response.status).toBe(413);
  });

  it("rejects an unsupported format with 415, whatever the extension and declared type", async () => {
    const response = await upload(Buffer.from("MZ\x90\x00 not a pdf", "latin1"), "talao.pdf");
    expect(response.status).toBe(415);
  });

  it("rejects an empty file with 400", async () => {
    const response = await upload(Buffer.alloc(0), "vazio.pdf");
    expect(response.status).toBe(400);
  });

  it("rejects a request without the file field with 400", async () => {
    const response = await fetch(new URL(`/api/workspace/${workspaceId}/files`, baseUrl), {
      method: "POST",
      body: new FormData(),
      headers: { "x-test-scope": "granted" },
    });
    expect(response.status).toBe(400);
  });

  it("answers a repeated uploadId with the same file, and different content with 409", async () => {
    const uploadId = randomUUID();
    const first = await upload(pdf(300), "talao.pdf", "granted", uploadId.toUpperCase());
    const repeated = await upload(pdf(300), "talao.pdf", "granted", uploadId);
    expect(first.status).toBe(201);
    expect(repeated.status).toBe(201);
    const body = (await first.json()) as { storedFileId: string };
    expect(body.storedFileId).toBe(uploadId);
    expect(await repeated.json()).toEqual(body);

    expect((await upload(pdf(301), "talao.pdf", "granted", uploadId)).status).toBe(409);
    expect((await upload(pdf(300), "talao.pdf", "other-workspace", uploadId)).status).toBe(409);
  });

  it("answers 503 when storing fails and finishes the upload on retry", async () => {
    const uploadId = randomUUID();
    const put = vi.spyOn(store, "put").mockRejectedValueOnce(new Error("disk full"));
    try {
      expect((await upload(pdf(300), "talao.pdf", "granted", uploadId)).status).toBe(503);
      expect((await download(uploadId)).status).toBe(404);
      expect((await upload(pdf(300), "talao.pdf", "granted", uploadId)).status).toBe(201);
      expect((await download(uploadId)).status).toBe(200);
    } finally {
      put.mockRestore();
    }
  });

  it("rejects an uploadId that is not a UUID with 400", async () => {
    expect((await upload(pdf(100), "talao.pdf", "granted", "../x")).status).toBe(400);
  });

  it("rejects a request without an authorised scope with 401", async () => {
    const response = await upload(pdf(100), "contrato.pdf", "none");
    expect(response.status).toBe(401);
  });
});

describe("GET /api/workspace/:workspaceId/files/:id", () => {
  it("returns the stored bytes as a private attachment", async () => {
    const content = pdf(512);
    const { storedFileId } = await uploadOk(content, "seguro Ana Nuñez.pdf");

    const response = await download(storedFileId);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(content);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-length")).toBe("512");
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="seguro Ana Nu_ez.pdf"; filename*=UTF-8''seguro%20Ana%20Nu%C3%B1ez.pdf`,
    );
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("answers 404 for a file of another workspace, exactly like a missing file", async () => {
    const { storedFileId } = await uploadOk(pdf(100), "contrato.pdf");
    const otherWorkspace = await download(storedFileId, "other-workspace");
    const missing = await download(randomUUID());
    expect(otherWorkspace.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await otherWorkspace.json()).toEqual(await missing.json());
  });

  it("answers 404 for a file that is not available", async () => {
    const uploadId = randomUUID();
    const put = vi.spyOn(store, "put").mockRejectedValueOnce(new Error("disk full"));
    await upload(pdf(100), "contrato.pdf", "granted", uploadId);
    put.mockRestore();
    expect((await repository.findById(workspaceId, uploadId))?.storageStatus).toBe("uploading");
    expect((await download(uploadId)).status).toBe(404);
  });

  it("answers 404 when the record exists but the object is gone", async () => {
    const { storedFileId } = await uploadOk(pdf(100), "contrato.pdf");
    await store.delete(`ws/${workspaceId}/${storedFileId}`);
    expect((await download(storedFileId)).status).toBe(404);
  });

  it("answers 404 instead of serving an object corrupted on disk", async () => {
    const { storedFileId } = await uploadOk(pdf(100), "contrato.pdf");
    const corrupted = pdf(100);
    corrupted[50] ^= 1; // same size, one bit changed
    await writeFile(join(root, "ws", workspaceId, storedFileId), corrupted);
    expect((await download(storedFileId)).status).toBe(404);
  });

  it("rejects an id that is not a UUID with 400", async () => {
    expect((await download("not-a-uuid")).status).toBe(400);
  });

  it("rejects a request without an authorised scope with 401", async () => {
    const { storedFileId } = await uploadOk(pdf(100), "contrato.pdf");
    expect((await download(storedFileId, "none")).status).toBe(401);
  });
});
