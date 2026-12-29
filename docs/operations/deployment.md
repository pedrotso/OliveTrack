# Deployment

`deploy/compose.yml` runs the whole application on any host with Docker and Compose. The hosting decision is still open ([Q-ARCH-02](../report/report.pdf)), so nothing here depends on a provider.

| Service | Purpose |
| --- | --- |
| `web` | Serves the PWA and sends `/api` to the API. It is the only service with a published port. |
| `api` | NestJS runtime image. Stores uploaded files in the `files` volume. |
| `db` | PostgreSQL 16, reachable only by the other services. |
| `migrate` | Release step that applies the reviewed migrations. It runs only when called. |
| `backup`, `restore` | See [backup and restore](backup-restore.md). |

## First installation

Run every command from the `deploy` folder of a clean clone.

1. Copy `.env.example` to `.env` and fill it in. The file explains each value. Git ignores `.env`; keep a copy of `BACKUP_PASSPHRASE` somewhere else.
2. Build the images, apply the migrations and start the services:

   ```sh
   docker compose build api migrate web
   docker compose run --rm migrate
   docker compose up -d --wait db api web
   docker compose up -d backup
   ```

3. Check the result at the address in `WEB_BIND`:
   - `/api/health` answers `{"ok":true}`.
   - `/` and `/app` open the application.
   - `docker compose ps` shows `api`, `db` and, after the first backup, `backup` as healthy.

The web server speaks plain HTTP on a local address. The host must provide HTTPS in front of it, because browsers install a PWA and run its service worker only over HTTPS (or on `localhost`).

## New release

1. Merge only with all checks passing, and try the release in a separate environment with synthetic data first (REL-06).
2. Review each new `migration.sql`. The previous API version must still work after it, or the images cannot be rolled back on their own. Add first, and remove old columns only in a later release.
3. Write down the current `RELEASE`, update the clone, and set `RELEASE` to the new `git rev-parse --short HEAD`. Do not delete the previous images.
4. Build, back up, migrate and start:

   ```sh
   docker compose build api migrate web
   docker compose run --rm backup bash /scripts/backup.sh
   docker compose run --rm migrate
   docker compose up -d --wait db api web
   ```

5. Repeat the checks of the first installation.

Stop if any command fails. A failed `migrate` leaves the previous API running.

## Rollback

| Situation | What to do |
| --- | --- |
| The new version misbehaves and its migrations are compatible with the previous one | Set `RELEASE` to the previous value and run `docker compose up -d --no-build --wait db api web`. The database stays as it is. |
| A migration is wrong but no data was lost | Write and review a new migration that corrects it. Prisma has no automatic "down" step. |
| A migration failed halfway | Read the error, correct the database, and mark the migration with `prisma migrate resolve` before running `migrate` again. |
| A migration destroyed or changed data | Restore the backup from step 4 into a new environment. Everything accepted after that backup is lost, so the team decides this. |

A rollback never asks users to clear the application's data: changes waiting on their devices must survive it (REL-06).

## Open decisions

- Host, region, cost and HTTPS entry point (Q-ARCH-02).
- Storage for files. The `local` driver writes to a Docker volume, so the API must stay on one machine with a persistent disk. An S3-compatible service needs a new driver, and a backup step that copies its files.
- Email server (`SMTP_URL`). Accounts cannot be verified without one.
- Encryption at rest of the database and file volumes (SEC-03), which depends on the host.
- Who operates the system and receives alerts (REL-05).
