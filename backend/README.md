# OliveTrack backend

The NestJS API runs with the `/api` prefix. The application module registers Prisma, liveness and the feature modules.

| Location | Responsibility |
| --- | --- |
| `src/health/` | API liveness at `GET /api/health`. |
| `src/prisma/` | Shared Prisma client and connection lifecycle. |
| `src/modules/auth/` and `src/modules/workspace/` | Account access and workspace scope. |
| `src/modules/property/` and `src/modules/campaign/` | Properties, parcels and campaign lifecycle. |
| `src/modules/worker/`, `src/modules/planning/` and `src/modules/attendance/` | Worker profiles, plans, attendance and actual work. |
| `src/modules/delivery/` | Deliveries, weighing, analyses and cooperative values. |
| `src/modules/document/` | Worker documents and signing. |
| `src/modules/indicator/` | Campaign indicators. |
| `src/modules/sync/` | Synchronisation of offline operations. |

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

P4 deploys the NestJS runtime image and provides a private PostgreSQL database for each deployed environment. A separate release step with the Prisma CLI applies reviewed migrations with `npm run db:deploy -w backend` before rollout. The Docker `build` target includes Prisma CLI. Set `DATABASE_URL` through the deployment’s secret configuration. Keep PostgreSQL behind the API and serve the frontend over HTTPS with `/api` routed to NestJS. [Prisma development and production workflow](https://docs.prisma.io/docs/orm/v6/prisma-migrate/workflows/development-and-production)

PostgreSQL stores the centrally accepted records. The PWA prepares authorised data in IndexedDB and stores each permitted offline change and its outbox operation in one local transaction. On opening the app or reconnecting, the PWA can send pending operations in dependency order. The API checks permissions, reuses the result for an identical operation ID, and validates the base revision before accepting the change in PostgreSQL. A stale base revision produces a conflict for review. The device then pulls authorised changes and deletion markers from its last saved cursor.

The [project report](../docs/report/report.pdf) defines the offline operation limits, data preparation, merge and recovery rules, and the hosting decisions still to be validated.
