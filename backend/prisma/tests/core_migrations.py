"""Integration checks for OliveTrack P3.1 on a disposable PostgreSQL 16 database."""

import os
from pathlib import Path
import shutil
import subprocess
import time
from uuid import uuid4

PRISMA = Path(__file__).resolve().parents[1]
MIGRATIONS = [
    PRISMA / "migrations" / name
    for name in (
        "20261204100000_identity",
        "20261204100100_property_campaign",
        "20261204100200_worker_planning",
    )
]
PSQL = [
    "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
    "-v", "VERBOSITY=verbose",
]
FIXTURES = {name: str(uuid4()) for name in (
    "workspace", "other_workspace", "owner", "manager", "membership",
    "property", "other_property", "parcel", "campaign", "plan",
    "worker", "other_worker", "planned_assignment", "second_planned_assignment",
    "attendance", "actual_assignment", "second_actual_assignment",
)}


def sql(statement, env, expected_error=None):
    result = subprocess.run(
        PSQL + ["-c", statement.format_map(FIXTURES)],
        env=env, text=True, capture_output=True, timeout=20,
    )
    if expected_error:
        assert result.returncode and f"ERROR:  {expected_error}:" in result.stderr, result.stderr
    else:
        assert result.returncode == 0, result.stderr
    return result.stdout.strip()


def apply(path, env):
    subprocess.run(PSQL + ["-f", str(path)], env=env, check=True, timeout=30)


def check_identity_and_scope(env):
    sql("""
        INSERT INTO workspace (id, name, business_timezone) VALUES
          ('{workspace}', 'Fixture farm', 'Europe/Madrid'),
          ('{other_workspace}', 'Isolation fixture', 'Europe/Madrid');
        INSERT INTO app_user (id, name, normalised_email) VALUES
          ('{owner}', 'Fixture owner', 'owner@example.test'),
          ('{manager}', 'Fixture manager', 'manager@example.test');
        INSERT INTO workspace_membership (id, workspace_id, user_id, workspace_role) VALUES
          ('{membership}', '{workspace}', '{manager}', 'manager');
        INSERT INTO workspace_membership (workspace_id, user_id, workspace_role) VALUES
          ('{workspace}', '{owner}', 'owner');
        INSERT INTO property (id, workspace_id, name, textual_location) VALUES
          ('{property}', '{workspace}', 'Property', 'Fixture'),
          ('{other_property}', '{workspace}', 'Other property', 'Fixture');
        INSERT INTO parcel (id, workspace_id, property_id, name)
          VALUES ('{parcel}', '{workspace}', '{property}', 'Parcel');
        INSERT INTO worker (id, workspace_id, full_name, telephone, official_id_type,
                            official_id_country, official_id_number) VALUES
          ('{worker}', '{workspace}', 'Fixture worker', '000', 'dni', 'ES', '000-TEST'),
          (gen_random_uuid(), '{workspace}', 'Duplicate identifier fixture', '000', 'dni', 'ES', '000TEST'),
          ('{other_worker}', '{other_workspace}', 'Other worker', '000', 'dni', 'ES', '000-TEST');
    """, env)
    assert sql("SELECT official_id_number FROM worker WHERE id = '{worker}'", env) == "000-TEST"
    sql("""INSERT INTO worker (workspace_id, full_name, telephone, official_id_type,
                               official_id_country, official_id_number)
           VALUES ('{workspace}', 'Fixture', '000', 'other', 'ES', '000')""", env, "23514")
    grant = """INSERT INTO access_grant (workspace_id, membership_id, property_id, operation_code)
        VALUES ('{workspace}', '{membership}', '{property}', 'fixture.view')"""
    sql(grant, env)
    sql(grant, env, "23505")
    sql("""INSERT INTO workspace_membership (workspace_id, user_id, workspace_role)
        VALUES ('{other_workspace}', '{owner}', 'owner')""", env, "23505")
    availability = """INSERT INTO worker_availability (workspace_id, membership_id, worker_id)
        VALUES ('{workspace}', '{membership}', '{worker}')"""
    sql(availability, env)
    sql(availability, env, "23505")
    sql(availability.replace("'{worker}'", "'{other_worker}'"), env, "23503")


def check_campaign_and_assignments(env):
    sql("""INSERT INTO harvest_campaign (id, workspace_id, name, planned_start_date)
        VALUES ('{campaign}', '{workspace}', 'Campaign', DATE '2026-12-01')""", env)
    coverage = """INSERT INTO campaign_coverage (workspace_id, campaign_id, property_id, parcel_id)
        VALUES ('{workspace}', '{campaign}', '{property}', {area})"""
    whole_property = coverage.replace("{area}", "NULL")
    parcel = coverage.replace("{area}", "'{parcel}'")
    sql(whole_property.replace("'{property}'", "'{other_property}'"), env)
    sql(whole_property.replace("'{property}'", "'{other_property}'"), env, "23505")
    sql(parcel, env)
    sql(parcel, env, "23505")
    sql(parcel.replace("'{property}'", "'{other_property}'"), env, "23503")
    sql("""UPDATE harvest_campaign SET lifecycle_status = 'closed',
             actual_start_date = '2026-12-02', actual_end_date = '2026-12-03'
           WHERE id = '{campaign}'""", env, "23514")
    sql("""UPDATE harvest_campaign SET lifecycle_status = 'in_progress'
           WHERE id = '{campaign}'""", env, "23514")
    sql("""
        UPDATE harvest_campaign SET lifecycle_status = 'in_progress', actual_start_date = '2026-12-02'
            WHERE id = '{campaign}';
        UPDATE harvest_campaign SET lifecycle_status = 'closed', actual_end_date = '2026-12-04'
            WHERE id = '{campaign}';
        UPDATE harvest_campaign SET lifecycle_status = 'in_progress', actual_end_date = NULL
            WHERE id = '{campaign}';
        INSERT INTO work_plan (id, workspace_id, campaign_id, work_date)
            VALUES ('{plan}', '{workspace}', '{campaign}', DATE '2026-12-03');
        INSERT INTO planned_assignment (id, workspace_id, plan_id, worker_id, property_id, parcel_id)
            VALUES ('{planned_assignment}', '{workspace}', '{plan}', '{worker}', '{property}', '{parcel}'),
                   ('{second_planned_assignment}', '{workspace}', '{plan}', '{worker}', '{other_property}', NULL);
        INSERT INTO daily_attendance (id, workspace_id, worker_id, work_date, attendance_status)
            VALUES ('{attendance}', '{workspace}', '{worker}', DATE '2026-12-03', 'present');
        INSERT INTO actual_work_assignment (id, workspace_id, attendance_id, worker_id,
                                            campaign_id, property_id, parcel_id, source_assignment_id)
            VALUES ('{actual_assignment}', '{workspace}', '{attendance}', '{worker}',
                    '{campaign}', '{property}', '{parcel}', '{planned_assignment}'),
                   ('{second_actual_assignment}', '{workspace}', '{attendance}', '{worker}',
                    '{campaign}', '{other_property}', NULL, '{second_planned_assignment}');
    """, env)
    sql("""UPDATE daily_attendance SET attendance_status = 'absent'
           WHERE id = '{attendance}'""", env, "23503")


def check_concurrent_overlap(insert, competing_insert, env, schema):
    holder_name = f"{schema}_holder"
    contender_name = f"{schema}_contender"
    holder = subprocess.Popen(
        PSQL, env=dict(env, PGAPPNAME=holder_name), text=True, stdin=subprocess.PIPE,
        stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    contender = None
    try:
        # Keep the first insert uncommitted until PostgreSQL reports the second writer waiting.
        holder.stdin.write(f"BEGIN;\n{insert.format_map(FIXTURES)};\n")
        holder.stdin.flush()
        deadline = time.monotonic() + 10
        ready_probe = f"""
            SELECT EXISTS (
                SELECT 1 FROM pg_stat_activity
                WHERE application_name = '{holder_name}' AND state = 'idle in transaction'
            )
        """
        while sql(ready_probe, env) != "t":
            if holder.poll() is not None or time.monotonic() >= deadline:
                raise AssertionError("The first writer did not finish its insert")
            time.sleep(0.05)
        contender = subprocess.Popen(
            PSQL + ["-c", competing_insert.format_map(FIXTURES)],
            env=dict(env, PGAPPNAME=contender_name),
            text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        )
        deadline = time.monotonic() + 10
        lock_probe = f"""
            SELECT EXISTS (
                SELECT 1 FROM pg_stat_activity AS waiting
                JOIN pg_stat_activity AS holding ON holding.pid = ANY(pg_blocking_pids(waiting.pid))
                WHERE waiting.application_name = '{contender_name}'
                  AND holding.application_name = '{holder_name}'
            )
        """
        while time.monotonic() < deadline:
            if sql(lock_probe, env) == "t":
                break
            if holder.poll() is not None or contender.poll() is not None:
                raise AssertionError("A writer exited before reaching the exclusion lock")
            time.sleep(0.05)
        else:
            raise AssertionError("The contender never waited on the first insert")
        _, holder_error = holder.communicate("COMMIT;\n", timeout=10)
        assert holder.returncode == 0, holder_error
        _, contender_error = contender.communicate(timeout=10)
        assert contender.returncode and "ERROR:  23P01:" in contender_error, contender_error
    finally:
        for process in (holder, contender):
            if process is not None and process.poll() is None:
                process.kill()
                process.communicate()


def check_intervals(env, schema):
    planned = """INSERT INTO planned_work_period
        (workspace_id, assignment_id, worker_id, planned_start, planned_end, capture_timezone)
        VALUES ('{workspace}', '{planned_assignment}', '{worker}',
                '2026-12-03 22:00:00+00', '2026-12-04 00:00:00+00', 'Europe/Madrid')"""
    actual = """INSERT INTO work_period
        (workspace_id, assignment_id, worker_id, actual_start, actual_end, capture_timezone, task_code)
        VALUES ('{workspace}', '{actual_assignment}', '{worker}',
                '2026-12-03 22:00:00+00', '2026-12-04 00:00:00+00', 'Europe/Madrid', 'harvest')"""
    # The same time may be recorded once in each independent set. Consecutive periods are valid.
    for insert, assignment in ((planned, "planned_assignment"), (actual, "actual_assignment")):
        competing = insert.replace("{" + assignment + "}", "{second_" + assignment + "}")
        check_concurrent_overlap(insert, competing, env, schema)
        sql(insert.replace("22:00:00", "20:00:00").replace(
            "2026-12-04 00:00:00", "2026-12-03 22:00:00"), env)
        sql(insert.replace("2026-12-04 00:00:00", "2026-12-03 22:00:00"), env, "23514")
    assert sql("SELECT count(*) FROM planned_work_period", env) == "2"
    assert sql("SELECT count(*) FROM work_period", env) == "2"


def check_rollback(env):
    for migration in reversed(MIGRATIONS):
        apply(migration / "rollback.sql", env)
    assert sql("SELECT count(*) FROM pg_tables WHERE schemaname = current_schema()", env) == "0"
    for migration in MIGRATIONS:
        apply(migration / "migration.sql", env)
    assert sql("SELECT count(*) FROM pg_tables WHERE schemaname = current_schema()", env) == "19"


def main():
    if not shutil.which("psql") or not os.environ.get("OLIVETRACK_TEST_DATABASE_URL"):
        raise SystemExit("Set OLIVETRACK_TEST_DATABASE_URL to a disposable database and install psql.")
    base_env = dict(os.environ, PGDATABASE=os.environ["OLIVETRACK_TEST_DATABASE_URL"])
    schema = f"p31_test_{uuid4().hex[:12]}"
    env = dict(base_env, PGOPTIONS=f"-c search_path={schema},public -c statement_timeout=15000")
    sql(f"CREATE SCHEMA {schema}", base_env)
    try:
        for migration in MIGRATIONS:
            apply(migration / "migration.sql", env)
        check_identity_and_scope(env)
        check_campaign_and_assignments(env)
        check_intervals(env, schema)
        check_rollback(env)
        print("P3.1 migrations, rollback/reapply, scope, lifecycle and overlap checks passed.")
    finally:
        sql(f"DROP SCHEMA {schema} CASCADE", base_env)


if __name__ == "__main__":
    main()
