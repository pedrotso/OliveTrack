# OliveTrack backend

The NestJS API runs with the `/api` prefix. The application module registers Prisma, liveness and the feature modules.

| Location | Responsibility |
| --- | --- |
| `src/health/` | API liveness at `GET /api/health`. |
| `src/prisma/` | Shared Prisma client and connection lifecycle. |
| `src/storage/` | Private file storage: server-side format and size validation, opaque keys, `POST` and `GET /:id` under `/api/workspace/:workspaceId/files`. |
| `src/modules/auth/` and `src/modules/workspace/` | Account access and workspace scope. |
| `src/modules/property/` and `src/modules/campaign/` | Properties, parcels and campaign lifecycle. |
| `src/modules/worker/`, `src/modules/planning/` and `src/modules/attendance/` | Worker profiles, plans, attendance and actual work. |
| `src/modules/delivery/` | Deliveries, weighing, analyses and cooperative values. |
| `src/modules/document/` | Worker documents and signing. |
| `src/modules/indicator/` | Campaign indicators. |
| `src/modules/sync/` | Synchronisation of offline operations. |

## Private file storage

`src/storage/` keeps uploaded files private behind the API (P4.3). Every file is validated on the server before it is stored:

- PDF, JPG/JPEG and PNG only, detected from the file content rather than the extension or declared type.
- At most 10,000,000 bytes per file (BR-044). Larger uploads receive `413`, unsupported formats `415`.
- Each accepted file gets a SHA-256 `contentHash` (SEC-08) and a new UUID.

Objects use the opaque key `ws/<workspace_id>/<stored_file_id>`. Keys never contain filenames, worker names or identification numbers; the original filename is metadata only. Stored objects are never overwritten, and access always goes through the business record and its grant, never through the key alone.

| Variable | Local example | Purpose |
| --- | --- | --- |
| `FILE_STORAGE_DRIVER` | `local` | Storage implementation. `local` writes to disk; an S3-compatible driver follows the hosting decision (Q-ARCH-02). |
| `FILE_STORAGE_DIR` | `.storage` | Folder for local files, relative to the backend folder. Git ignores `.storage/`. |

`POST /api/workspace/:workspaceId/files` takes the multipart field `file` and an optional `uploadId`. The service records the metadata as `uploading`, stores the object, reads it back, and marks the record `available` only when its size and SHA-256 digest match the received bytes.

`uploadId` is a UUID that the client generates and repeats on every retry. It becomes the `storedFileId`:

| Situation | Answer |
| --- | --- |
| Storing or checking the object failed | `503`. The record stays `uploading`; the same request finishes the upload. |
| The upload had already finished | `201` with the same file. No second file is created. |
| Same `uploadId` with different content, account or workspace | `409` |

A retry sends the whole file again (at most 10 MB); it does not continue from the last byte. Without `uploadId`, a repeated request creates another file.

Before linking a file to a document, ticket or signature, call `FileIntegrityService.requireAssociable(workspaceId, storedFileId)`. It re-reads the object and throws `StoredObjectUnavailableError` if the file is missing, unavailable or corrupted. Downloads make the same check and answer `404`, and the API logs the id of the damaged file.

`GET /api/workspace/:workspaceId/files/:id` returns an available file as a private attachment (`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`).

Both routes require a session and an active membership of the workspace (`AuthGuard`, `AccessPolicyGuard`). `FileAccessService` then applies these rules:

| Action | Owner | Manager |
| --- | --- | --- |
| Upload | Yes | With a weighing, analysis or financial entry or correction grant, or `document.upload`, on any property |
| Open evidence of a ticket, analysis or valuation | Yes | With `source_attachment.consult` on every property of that delivery |
| Open a file that is not linked to a record | Yes | Only the account that sent it |
| Open a worker document, template, signature or signed PDF | Yes | No. The document routes (P5.3) must check the category and the worker, then call `FileRetrievalService`. |

A file that the caller may not open answers `404`, like a missing one. The upload grant is checked for any property because a new file is not linked to one yet: **the feature that links the file must check the grant for its property.**

Metadata is kept in the `stored_file` table; `available_at` stays empty until the object is confirmed. Unit tests use an in-memory repository, and `test/files.integration.test.cjs` checks the table, the sessions and the grants with PostgreSQL.

Nothing removes abandoned uploads yet, or the objects of rows deleted by `replace_document_version` and `replace_source_attachment_file`.

## Adding feature behaviour

Each feature module registers its own controller and service. Add HTTP routes and input validation in the controller. Put business rules and persistence calls in the service. Export providers when another module needs them. Shared request schemas and calculations belong in `@app/shared`.

The feature controllers are ready for routes as the corresponding issues are implemented. The unit suite verifies that Nest registers each module and injects its service. Add behaviour tests alongside the feature as `*.spec.ts` files. The integration suite boots the API, checks its health response and queries PostgreSQL after migrations.

## Database migrations

Compose runs PostgreSQL 16 locally. Copy `backend/.env.example` to `backend/.env` on first setup. `DATABASE_URL` is read by the backend and Prisma CLI. From the repository root, run `npm run db:up` and then `npm run db:migrate`.

The checked-in migrations include the initial schema from the project skeleton and the forward migration that removes its example tables. Keep both migrations and `migration_lock.toml` in version control. Existing databases have entries for these versions in `_prisma_migrations`. Applying the full history to a new database leaves no example tables. P3 adds the agricultural models and their migrations. [Prisma migration history](https://docs.prisma.io/docs/orm/v6/prisma-migrate/understanding-prisma-migrate/migration-histories)

For a new schema change, edit `backend/prisma/schema.prisma`, generate a named migration against a development database, and review and commit its SQL with the schema change. Use a disposable database for verifying new migrations and for the PostgreSQL integration suite.

## API checks

From the repository root, run `npm run build` and `npm test`. For the PostgreSQL integration check, set `DATABASE_URL` and `TEST_DATABASE_URL` to the same disposable PostgreSQL database before running these commands.

```sh
npm run db:deploy -w backend
npm run test:integration -w backend
```

The integration test requires PostgreSQL to respond and reads the applied migration ledger. `GET /api/health` on its own checks API liveness. See the [Docker smoke test](../README.md#test-the-backend-container-locally) for running the runtime image.

## Planned deployment and offline data

The [deployment guide](../docs/operations/deployment.md) and the [backup guide](../docs/operations/backup-restore.md) describe the production stack in `deploy/`. P4 deploys the NestJS runtime image and provides a private PostgreSQL database for each deployed environment. A separate release step with the Prisma CLI applies reviewed migrations with `npm run db:deploy -w backend` before rollout. The Docker `build` target includes Prisma CLI. Set `DATABASE_URL` through the deployment’s secret configuration. Keep PostgreSQL behind the API and serve the frontend over HTTPS with `/api` routed to NestJS. [Prisma development and production workflow](https://docs.prisma.io/docs/orm/v6/prisma-migrate/workflows/development-and-production)

PostgreSQL stores the centrally accepted records. The PWA prepares authorised data in IndexedDB and stores each permitted offline change and its outbox operation in one local transaction. On opening the app or reconnecting, the PWA can send pending operations in dependency order. The API checks permissions, reuses the result for an identical operation ID, and validates the base revision before accepting the change in PostgreSQL. A stale base revision produces a conflict for review. The device then pulls authorised changes and deletion markers from its last saved cursor.

The [project report](../docs/report/report.pdf) defines the offline operation limits, data preparation, merge and recovery rules, and the hosting decisions still to be validated.
