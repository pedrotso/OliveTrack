# Backup and restore

| Target (REL-04) | Value | How it is met |
| --- | --- | --- |
| Data loss, RPO | At most 24 hours | A backup is made when the newest one is 23 hours old. |
| Time to restore, RTO | At most 4 hours | Measured in the rehearsals below. |
| Retention | At least 14 days | Older backups are removed only after a new one has been written and checked. |

## What a backup contains

Each `olivetrack-<UTC date>.tar.gpg` holds the database and the stored files together, with their SHA-256 checksums, encrypted with AES-256 (`gpg`, using `BACKUP_PASSPHRASE`). **Without the passphrase no backup can be opened.**

The database is copied before the files. A file is recorded as available only after it is stored, so every file named in the database copy is also in the backup.

## Daily operation

The `backup` service works on its own after `docker compose up -d backup`. If a backup fails it writes `BACKUP FAILED` to its log and tries again after 5 minutes. It becomes `unhealthy` in `docker compose ps` when there is no backup from the last 25 hours.

```sh
docker compose logs backup                                # results
docker compose run --rm backup bash /scripts/backup.sh    # make one now
```

Two things depend on the host and are **not in place yet**:

- **A copy on another machine.** `BACKUP_DIR` is on the same machine as the data. Losing that machine would lose both.
- **An alert that reaches a person.** Someone has to look at the state above until the host's monitoring reads it.

## Restore

The restore only writes to an empty database and an empty file folder. It refuses to run over existing data, so use a new environment and keep the damaged one for analysis.

1. On the new machine, or with a different project name (`docker compose -p <name>`) and a free `WEB_BIND`, prepare `.env` with the same `BACKUP_PASSPHRASE` and the `RELEASE` that was running. Put the backup in `BACKUP_DIR` and build the images if they are missing.
2. Start only the database and restore:

   ```sh
   docker compose up -d --wait db
   docker compose run --rm restore /backups/olivetrack-<date>.tar.gpg
   ```

   The last line reports the time taken and how many files were checked against their recorded size and digest. A missing or damaged file is listed and the command fails.
3. **Before users return**, repeat the deletions and access revocations made after the backup (REL-04 d). The backup does not know about them. If they cannot be determined, keep the affected data inaccessible.
4. Start the application with `docker compose up -d --wait db api web`, then `docker compose up -d backup`, and check it as in the [deployment guide](deployment.md).

If a restore fails halfway, remove that new environment and start again from an empty one.

## Rehearsal record

Record only what was executed. RPO is measured from the start of the backup to the incident; RTO from the decision to restore until `/api/health` answers and the files are checked.

| Date | Environment | Data | Backup | Restore | Result |
| --- | --- | --- | --- | --- | --- |
| 2026-12-23 | Developer computer, Windows 11, Docker 29.10.2, PostgreSQL 16 | Synthetic: 43 tables (six migrations from PR 37, not yet in `main`), 200 PDF files, 190 MB | 21 s, 200 MB | 8 s for the data; 23 s until the API answered | The database copy and the digests of all 200 files were identical to the source. |
| 2026-12-28 | Same computer, clean clone at `ac7b97a` | Synthetic: 47 tables (schema from `main`), 200 PDF files sent through the API, 190 MB, 100 of them linked to worker documents | 23 s, 200 MB | 14 s for the data; 39 s until the API answered; 48 s including the download of every file | The database copy was identical. All 200 files opened through the restored API with the original session and matched their digests. The 100 document versions kept their links. |

On 2026-12-23, the restore refused a wrong passphrase and a database with data, and reported a file with one changed bit. The backup removed test archives aged 15 and 16 days and kept those aged 13 and 14.

These rehearsals show that the procedure works. They do **not** prove the RTO of the real service: repeat one on the chosen host before going live (REL-04 e).
