"""Integration checks for OliveTrack domain migrations on disposable PostgreSQL 16."""

import os
from pathlib import Path
import shutil
import subprocess
import time
from uuid import uuid4

PRISMA = Path(__file__).resolve().parents[1]
P31_MIGRATIONS = [
    PRISMA / "migrations" / name
    for name in (
        "20261204100000_identity",
        "20261204100100_property_campaign",
        "20261204100200_worker_planning",
    )
]
P32_MIGRATIONS = [
    PRISMA / "migrations" / name
    for name in (
        "20261214100000_deliveries_results",
        "20261214100100_documents_files",
        "20261214100200_sync_security_integrity",
    )
]
P5_MIGRATIONS = [
    PRISMA / "migrations" / "20261229010000_p5_domain_contracts",
]
ALL_MIGRATIONS = P31_MIGRATIONS + P32_MIGRATIONS + P5_MIGRATIONS
PSQL = [
    "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
    "-v", "VERBOSITY=verbose",
]
DIGEST_A = "a" * 64
DIGEST_B = "b" * 64
DIGEST_C = "c" * 64
FIXTURES = {name: str(uuid4()) for name in (
    "workspace", "other_workspace", "owner", "manager", "membership",
    "property", "other_property", "parcel", "parcel_b", "worker",
    "campaign_main", "campaign_whole", "campaign_parcel_a", "campaign_parcel_b",
    "campaign_parcel_c", "campaign_empty",
    "delivery", "delivery_cancelled", "delivery_delete",
    "transport", "batch", "ticket", "analysis", "valuation",
    "file_ticket", "file_analysis", "file_valuation", "file_unready", "file_no_digest",
    "file_doc_v1", "file_doc_v2", "file_sig_v1", "file_rend_v1", "file_template",
    "file_att_v2", "att_ticket",
    "doc", "doc_generated", "template", "version_v1", "version_v2", "version_gen",
    "signature_v1", "rendition_v1",
    "legacy_delivery", "legacy_transport", "legacy_batch", "legacy_ticket", "legacy_valuation",
)}
FIXTURES.update(digest_a=DIGEST_A, digest_b=DIGEST_B, digest_c=DIGEST_C)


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


def seed_core(env):
    sql("""
        INSERT INTO workspace (id, name, business_timezone) VALUES
          ('{workspace}', 'Fixture farm', 'Europe/Madrid'),
          ('{other_workspace}', 'Isolation fixture', 'Europe/Madrid');
        INSERT INTO app_user (id, name, normalised_email) VALUES
          ('{owner}', 'Fixture owner', 'owner-p32@example.test'),
          ('{manager}', 'Fixture manager', 'manager-p32@example.test');
        INSERT INTO workspace_membership (id, workspace_id, user_id, workspace_role) VALUES
          ('{membership}', '{workspace}', '{manager}', 'manager');
        INSERT INTO workspace_membership (workspace_id, user_id, workspace_role) VALUES
          ('{workspace}', '{owner}', 'owner');
        INSERT INTO property (id, workspace_id, name, textual_location) VALUES
          ('{property}', '{workspace}', 'Main property', 'Fixture'),
          ('{other_property}', '{workspace}', 'Other property', 'Fixture');
        INSERT INTO parcel (id, workspace_id, property_id, name) VALUES
          ('{parcel}', '{workspace}', '{property}', 'Parcel A'),
          ('{parcel_b}', '{workspace}', '{property}', 'Parcel B');
        INSERT INTO worker (id, workspace_id, full_name, telephone, official_id_type,
                            official_id_country, official_id_number) VALUES
          ('{worker}', '{workspace}', 'Fixture worker', '000', 'dni', 'ES', '000-P32');
        INSERT INTO harvest_campaign (id, workspace_id, name, planned_start_date) VALUES
          ('{campaign_main}', '{workspace}', 'Main', DATE '2026-12-01'),
          ('{campaign_whole}', '{workspace}', 'Whole property race', DATE '2026-12-01'),
          ('{campaign_parcel_a}', '{workspace}', 'Parcel A race', DATE '2026-12-01'),
          ('{campaign_parcel_b}', '{workspace}', 'Parcel B first', DATE '2026-12-01'),
          ('{campaign_parcel_c}', '{workspace}', 'Parcel B second', DATE '2026-12-01'),
          ('{campaign_empty}', '{workspace}', 'No coverage', DATE '2026-12-01');
        INSERT INTO campaign_coverage (workspace_id, campaign_id, property_id, parcel_id) VALUES
          ('{workspace}', '{campaign_main}', '{property}', '{parcel}'),
          ('{workspace}', '{campaign_whole}', '{other_property}', NULL),
          ('{workspace}', '{campaign_parcel_a}', '{property}', '{parcel}'),
          ('{workspace}', '{campaign_parcel_b}', '{property}', '{parcel_b}'),
          ('{workspace}', '{campaign_parcel_c}', '{property}', '{parcel_b}');
    """, env)


def seed_legacy_valuation(env):
    sql("""
        BEGIN;
        INSERT INTO delivery (id, workspace_id, campaign_id, destination_name)
          VALUES ('{legacy_delivery}', '{workspace}', '{campaign_main}', 'Legacy mill');
        INSERT INTO transport_record (id, workspace_id, delivery_id, driver_worker_id, vehicle_reference)
          VALUES ('{legacy_transport}', '{workspace}', '{legacy_delivery}', '{worker}', 'LEGACY-01');
        INSERT INTO olive_batch (id, workspace_id, delivery_id, property_id, parcel_id, collection_origin)
          VALUES ('{legacy_batch}', '{workspace}', '{legacy_delivery}', '{property}', '{parcel}', 'Legacy origin');
        COMMIT;
        INSERT INTO weighing_ticket (id, workspace_id, delivery_id)
          VALUES ('{legacy_ticket}', '{workspace}', '{legacy_delivery}');
        INSERT INTO ticket_valuation (id, workspace_id, ticket_id, amount, currency, valuation_status)
          VALUES ('{legacy_valuation}', '{workspace}', '{legacy_ticket}', 10.00, 'EUR', 'provisional');
    """, env)


def check_p5_contract_migration(env):
    legacy = sql("""
        SELECT amount::text || '|' || coalesce(reported_date::text, 'NULL') || '|'
               || coalesce(source_reference, 'NULL') || '|' || coalesce(observations, 'NULL')
        FROM ticket_valuation WHERE id = '{legacy_valuation}'
    """, env)
    assert legacy == "10.00|NULL|NULL|NULL", legacy

    sql("UPDATE worker SET notes = 'Known profile note' WHERE id = '{worker}'", env)
    assert sql("SELECT notes FROM worker WHERE id = '{worker}'", env) == "Known profile note"


def check_deliveries_and_results(env):
    # Delivery without transport or batch fails deferred minimum-child check at COMMIT.
    sql("""
        BEGIN;
        INSERT INTO delivery (id, workspace_id, campaign_id, destination_name)
          VALUES (gen_random_uuid(), '{workspace}', '{campaign_main}', 'Orphan mill');
        COMMIT;
    """, env, "23514")

    # Valid delivery created atomically with 1 transport_record and 1 olive_batch.
    sql("""
        BEGIN;
        INSERT INTO delivery (id, workspace_id, campaign_id, destination_name,
                              delivery_status, delivered_at)
          VALUES ('{delivery}', '{workspace}', '{campaign_main}', 'Co-op North',
                  'delivered', '2026-12-10 10:00:00+00');
        INSERT INTO transport_record (id, workspace_id, delivery_id, driver_worker_id,
                                      vehicle_reference, departure_at)
          VALUES ('{transport}', '{workspace}', '{delivery}', '{worker}',
                  'TRK-01', '2026-12-10 08:00:00+00');
        INSERT INTO olive_batch (id, workspace_id, delivery_id, property_id, parcel_id,
                                 collection_origin, known_weight_kg, reported_variety, harvesting_method)
          VALUES ('{batch}', '{workspace}', '{delivery}', '{property}', '{parcel}',
                  'North slope', 929.1234567890, 'Picual', 'Tree-picked');
        COMMIT;
    """, env)
    assert sql("SELECT reported_variety || '|' || harvesting_method FROM olive_batch WHERE id = '{batch}'", env) == "Picual|Tree-picked"

    # Removing the last batch fails deferred check.
    sql("BEGIN; DELETE FROM olive_batch WHERE id = '{batch}'; COMMIT;", env, "23514")

    # Batch outside campaign coverage fails.
    sql("""
        INSERT INTO olive_batch (workspace_id, delivery_id, property_id, parcel_id,
                                 collection_origin)
          VALUES ('{workspace}', '{delivery}', '{other_property}', NULL, 'Uncovered');
    """, env, "23514")

    # Arrival before departure fails.
    sql("""
        UPDATE delivery SET delivered_at = '2026-12-10 07:00:00+00'
        WHERE id = '{delivery}';
    """, env, "23514")

    # Ticket precision: NULL assigned_weight_kg allowed, unique per delivery.
    sql("""
        INSERT INTO weighing_ticket (id, workspace_id, delivery_id, assigned_weight_kg,
                                     reported_duration_seconds)
          VALUES ('{ticket}', '{workspace}', '{delivery}', NULL, 320);
    """, env)
    sql("""
        INSERT INTO weighing_ticket (workspace_id, delivery_id, assigned_weight_kg)
          VALUES ('{workspace}', '{delivery}', 500);
    """, env, "23505")
    sql("""
        UPDATE weighing_ticket SET assigned_weight_kg = 929.5000000000
        WHERE id = '{ticket}';
    """, env)

    # EUR ticket adjustment rejects > 2 decimal places; 2 decimal places succeeds.
    sql("""
        INSERT INTO ticket_adjustment (workspace_id, ticket_id, adjustment_type,
                                       reported_value, unit)
          VALUES ('{workspace}', '{ticket}', 'penalty', 12.345, 'EUR');
    """, env, "23514")
    sql("""
        INSERT INTO ticket_adjustment (workspace_id, ticket_id, adjustment_type,
                                       reported_value, unit)
          VALUES ('{workspace}', '{ticket}', 'penalty', 12.34, 'EUR');
    """, env)

    # Yield analysis unique per delivery and bounded [0, 100].
    sql("""
        INSERT INTO yield_analysis (workspace_id, delivery_id, yield_percentage)
          VALUES ('{workspace}', '{delivery}', 100.01);
    """, env, "23514")
    sql("""
        INSERT INTO yield_analysis (id, workspace_id, delivery_id, yield_percentage)
          VALUES ('{analysis}', '{workspace}', '{delivery}', 21.4567890123);
    """, env)
    sql("""
        INSERT INTO yield_analysis (workspace_id, delivery_id, yield_percentage)
          VALUES ('{workspace}', '{delivery}', 22.0);
    """, env, "23505")

    # Valuation unique per ticket with 2-decimal-place numeric(20, 2) money storage.
    sql("""
        INSERT INTO ticket_valuation (id, workspace_id, ticket_id, amount, currency,
                                      valuation_status, reported_date, source_reference, observations)
          VALUES ('{valuation}', '{workspace}', '{ticket}', 1234.56, 'EUR', 'provisional',
                  DATE '2026-12-10', 'COOP-123', 'Reported by cooperative');
    """, env)
    assert sql("""
        SELECT amount::text || '|' || reported_date::text || '|' || source_reference || '|' || observations
        FROM ticket_valuation WHERE id = '{valuation}'
    """, env) == "1234.56|2026-12-10|COOP-123|Reported by cooperative"
    sql("""
        INSERT INTO ticket_valuation (workspace_id, ticket_id, amount, currency,
                                      valuation_status)
          VALUES ('{workspace}', '{ticket}', 2000.00, 'EUR', 'final');
    """, env, "23505")
    sql("""
        INSERT INTO ticket_valuation (workspace_id, ticket_id, amount, currency,
                                      valuation_status)
          VALUES ('{workspace}', '{ticket}', 10.00, 'eur', 'final');
    """, env, "23514")

    # Cancelled delivery rejects reinstatement and rejects new ticket/analysis.
    sql("""
        BEGIN;
        INSERT INTO delivery (id, workspace_id, campaign_id, destination_name)
          VALUES ('{delivery_cancelled}', '{workspace}', '{campaign_main}', 'Cancelled mill');
        INSERT INTO transport_record (workspace_id, delivery_id, driver_worker_id, vehicle_reference)
          VALUES ('{workspace}', '{delivery_cancelled}', '{worker}', 'TRK-02');
        INSERT INTO olive_batch (workspace_id, delivery_id, property_id, parcel_id, collection_origin)
          VALUES ('{workspace}', '{delivery_cancelled}', '{property}', '{parcel}', 'Origin');
        COMMIT;
        UPDATE delivery
          SET delivery_status = 'cancelled',
              cancelled_at = '2026-12-10 12:00:00+00',
              cancelled_by_user_id = '{owner}',
              cancellation_reason = 'Refused load'
          WHERE id = '{delivery_cancelled}';
    """, env)
    sql("""
        UPDATE delivery SET delivery_status = 'in_transport',
            cancelled_at = NULL, cancelled_by_user_id = NULL, cancellation_reason = NULL
        WHERE id = '{delivery_cancelled}';
    """, env, "23514")
    sql("""
        INSERT INTO weighing_ticket (workspace_id, delivery_id, assigned_weight_kg)
          VALUES ('{workspace}', '{delivery_cancelled}', 100);
    """, env, "23514")
    sql("""
        INSERT INTO yield_analysis (workspace_id, delivery_id, yield_percentage)
          VALUES ('{workspace}', '{delivery_cancelled}', 18.5);
    """, env, "23514")


def check_documents_files_and_attachments(env):
    # Upload limit 10,000,000 bytes, supported media types, and digest format.
    sql("""
        INSERT INTO stored_file (id, workspace_id, storage_key, original_filename,
                                 media_type, byte_size, content_hash, available_at) VALUES
          ('{file_ticket}', '{workspace}', 'k/ticket', 'ticket.pdf', 'application/pdf', 10000000, '{digest_a}', CURRENT_TIMESTAMP(3)),
          ('{file_analysis}', '{workspace}', 'k/analysis', 'analysis.jpg', 'image/jpeg', 50000, '{digest_a}', CURRENT_TIMESTAMP(3)),
          ('{file_valuation}', '{workspace}', 'k/valuation', 'val.png', 'image/png', 50000, '{digest_a}', CURRENT_TIMESTAMP(3)),
          ('{file_unready}', '{workspace}', 'k/unready', 'pending.pdf', 'application/pdf', 1000, '{digest_a}', NULL),
          ('{file_no_digest}', '{workspace}', 'k/nodigest', 'nodigest.pdf', 'application/pdf', 1000, NULL, CURRENT_TIMESTAMP(3)),
          ('{file_doc_v1}', '{workspace}', 'k/doc1', 'doc1.pdf', 'application/pdf', 2000, '{digest_a}', CURRENT_TIMESTAMP(3)),
          ('{file_doc_v2}', '{workspace}', 'k/doc2', 'doc2.pdf', 'application/pdf', 2500, '{digest_b}', CURRENT_TIMESTAMP(3)),
          ('{file_sig_v1}', '{workspace}', 'k/sig1', 'sig1.png', 'image/png', 1500, '{digest_a}', CURRENT_TIMESTAMP(3)),
          ('{file_rend_v1}', '{workspace}', 'k/rend1', 'rend1.pdf', 'application/pdf', 3000, '{digest_a}', CURRENT_TIMESTAMP(3)),
          ('{file_template}', '{workspace}', 'k/tpl', 'tpl.pdf', 'application/pdf', 4000, '{digest_a}', CURRENT_TIMESTAMP(3)),
          ('{file_att_v2}', '{workspace}', 'k/ticket2', 'ticket2.pdf', 'application/pdf', 1200, '{digest_c}', CURRENT_TIMESTAMP(3));
    """, env)
    sql("""
        INSERT INTO stored_file (workspace_id, storage_key, original_filename,
                                 media_type, byte_size, content_hash, available_at)
          VALUES ('{workspace}', 'k/toobig', 'big.pdf', 'application/pdf', 10000001, '{digest_a}', CURRENT_TIMESTAMP(3));
    """, env, "23514")
    sql("""
        INSERT INTO stored_file (workspace_id, storage_key, original_filename,
                                 media_type, byte_size, content_hash, available_at)
          VALUES ('{workspace}', 'k/badtype', 'bad.exe', 'application/octet-stream', 100, '{digest_a}', CURRENT_TIMESTAMP(3));
    """, env, "23514")
    sql("""
        INSERT INTO stored_file (workspace_id, storage_key, original_filename,
                                 media_type, byte_size, content_hash, available_at)
          VALUES ('{workspace}', 'k/badhash', 'bad.pdf', 'application/pdf', 100, 'not-a-sha256', CURRENT_TIMESTAMP(3));
    """, env, "23514")

    # SourceAttachment: three mutually exclusive targets.
    sql("""
        INSERT INTO source_attachment (workspace_id, stored_file_id)
          VALUES ('{workspace}', '{file_ticket}');
    """, env, "23514")
    sql("""
        INSERT INTO source_attachment (workspace_id, stored_file_id, ticket_id, analysis_id)
          VALUES ('{workspace}', '{file_ticket}', '{ticket}', '{analysis}');
    """, env, "23514")
    sql("""
        INSERT INTO source_attachment (workspace_id, stored_file_id, ticket_id, analysis_id, valuation_id)
          VALUES ('{workspace}', '{file_ticket}', '{ticket}', '{analysis}', '{valuation}');
    """, env, "23514")
    sql("""
        INSERT INTO source_attachment (id, workspace_id, stored_file_id, ticket_id)
          VALUES ('{att_ticket}', '{workspace}', '{file_ticket}', '{ticket}');
        INSERT INTO source_attachment (workspace_id, stored_file_id, analysis_id)
          VALUES ('{workspace}', '{file_analysis}', '{analysis}');
        INSERT INTO source_attachment (workspace_id, stored_file_id, valuation_id)
          VALUES ('{workspace}', '{file_valuation}', '{valuation}');
    """, env)
    sql("""
        INSERT INTO source_attachment (workspace_id, stored_file_id, analysis_id)
          VALUES ('{workspace}', '{file_ticket}', '{analysis}');
    """, env, "23505")

    # Attachment replacement switches file and deletes old file; unready file fails.
    sql("""SELECT replace_source_attachment_file('{workspace}', '{att_ticket}', '{file_unready}')""", env, "23514")
    assert sql("SELECT stored_file_id FROM source_attachment WHERE id = '{att_ticket}'", env) == FIXTURES["file_ticket"]
    sql("""SELECT replace_source_attachment_file('{workspace}', '{att_ticket}', '{file_att_v2}')""", env)
    assert sql("SELECT count(*) FROM stored_file WHERE id = '{file_ticket}'", env) == "0"

    # Document, DocumentVersion (SEC-08 digest + availability + current-only replacement).
    sql("""
        INSERT INTO document (id, workspace_id, worker_id, title, document_category)
          VALUES ('{doc}', '{workspace}', '{worker}', 'Contract', 'contract');
    """, env)
    sql("""
        INSERT INTO document_version (workspace_id, document_id, worker_id, version_number,
                                      source_file_id, origin_kind)
          VALUES ('{workspace}', '{doc}', '{worker}', 1, '{file_unready}', 'uploaded');
    """, env, "23514")
    sql("""
        INSERT INTO document_version (workspace_id, document_id, worker_id, version_number,
                                      source_file_id, origin_kind)
          VALUES ('{workspace}', '{doc}', '{worker}', 1, '{file_no_digest}', 'uploaded');
    """, env, "23514")
    sql("""
        INSERT INTO document_version (id, workspace_id, document_id, worker_id, version_number,
                                      source_file_id, origin_kind)
          VALUES ('{version_v1}', '{workspace}', '{doc}', '{worker}', 1, '{file_doc_v1}', 'uploaded');
        INSERT INTO worker_signature (id, workspace_id, worker_id, version_id,
                                      initiated_by_user_id, signature_file_id,
                                      client_signed_at, capture_timezone, server_accepted_at)
          VALUES ('{signature_v1}', '{workspace}', '{worker}', '{version_v1}',
                  '{owner}', '{file_sig_v1}', '2026-12-11 09:00:00+00',
                  'Europe/Madrid', '2026-12-11 09:01:00+00');
        INSERT INTO document_rendition (id, workspace_id, version_id, worker_id,
                                        stored_file_id, generated_at)
          VALUES ('{rendition_v1}', '{workspace}', '{version_v1}', '{worker}',
                  '{file_rend_v1}', '2026-12-11 09:02:00+00');
    """, env)
    # Single current DocumentVersion per document.
    sql("""
        INSERT INTO document_version (workspace_id, document_id, worker_id, version_number,
                                      source_file_id, origin_kind)
          VALUES ('{workspace}', '{doc}', '{worker}', 2, '{file_doc_v2}', 'uploaded');
    """, env, "23505")
    # SEC-08: integrity metadata of active source file is immutable.
    sql("UPDATE stored_file SET content_hash = '{digest_c}' WHERE id = '{file_doc_v1}'", env, "23514")
    # Failed replacement preserves v1, signature, and rendition.
    sql("""
        SELECT replace_document_version(
            '{workspace}', '{doc}', gen_random_uuid(), '{file_no_digest}', 'uploaded'
        );
    """, env, "23514")
    assert sql("SELECT count(*) FROM worker_signature WHERE id = '{signature_v1}'", env) == "1"
    # Successful replacement removes old rendition, signature, version, and unreferenced files.
    sql("""
        SELECT replace_document_version(
            '{workspace}', '{doc}', '{version_v2}', '{file_doc_v2}', 'uploaded', '{owner}'
        );
    """, env)
    assert sql("SELECT count(*) FROM document_version WHERE id = '{version_v1}'", env) == "0"
    assert sql("SELECT count(*) FROM worker_signature WHERE id = '{signature_v1}'", env) == "0"
    assert sql("SELECT count(*) FROM document_rendition WHERE id = '{rendition_v1}'", env) == "0"
    assert sql("SELECT version_number FROM document_version WHERE id = '{version_v2}'", env) == "2"
    assert sql("SELECT count(*) FROM stored_file WHERE id IN ('{file_doc_v1}', '{file_sig_v1}', '{file_rend_v1}')", env) == "0"

    # Generated DocumentVersion preserves frozen template snapshot after template updates.
    sql("""
        INSERT INTO document_template (id, workspace_id, name, document_category,
                                       template_file_id, field_schema, revision)
          VALUES ('{template}', '{workspace}', 'PPE receipt', 'other',
                  '{file_template}', '{{"items": ["gloves"]}}'::jsonb, 1);
        INSERT INTO document (id, workspace_id, worker_id, title, document_category, form_type)
          VALUES ('{doc_generated}', '{workspace}', '{worker}', 'PPE 2026', 'other', 'ppe_receipt');
        INSERT INTO document_version (id, workspace_id, document_id, worker_id, version_number,
                                      source_file_id, origin_kind, template_id,
                                      template_revision, input_snapshot)
          VALUES ('{version_gen}', '{workspace}', '{doc_generated}', '{worker}', 1,
                  '{file_doc_v2}', 'generated', '{template}',
                  1, '{{"role": "harvester"}}'::jsonb);
        UPDATE document_template
          SET revision = 2, field_schema = '{{"items": ["helmet"]}}'::jsonb
          WHERE id = '{template}';
    """, env)
    assert sql("SELECT template_revision FROM document_version WHERE id = '{version_gen}'", env) == "1"
    assert sql("SELECT input_snapshot->>'role' FROM document_version WHERE id = '{version_gen}'", env) == "harvester"
    sql("""
        UPDATE document_version SET input_snapshot = '{{"role": "driver"}}'::jsonb
        WHERE id = '{version_gen}';
    """, env, "23514")


def check_sync_retention_and_lifecycle(env):
    # Verify no field-by-field history columns exist on sync_change_feed.
    forbidden = sql("""
        SELECT count(*) FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'sync_change_feed'
          AND column_name IN ('old_values', 'new_values', 'diff', 'payload');
    """, env)
    assert forbidden == "0"

    # 90-day retention CHECK rejects invalid windows and defaults valid +90 days.
    sql("""
        INSERT INTO sync_operation_outcome (workspace_id, operation_id, origin_user_id,
            entity_type, entity_id, operation_kind, request_fingerprint,
            client_version, payload_version, outcome_status, processed_at, expires_at)
          VALUES ('{workspace}', gen_random_uuid(), '{owner}', 'delivery', '{delivery}',
                  'create', '{digest_a}', '1.0.0', '1', 'accepted',
                  '2026-12-01 00:00:00+00', '2026-12-15 00:00:00+00');
    """, env, "23514")
    sql("""
        INSERT INTO sync_operation_outcome (workspace_id, operation_id, origin_user_id,
            entity_type, entity_id, operation_kind, request_fingerprint,
            client_version, payload_version, outcome_status, processed_at)
          VALUES
            ('{workspace}', gen_random_uuid(), '{owner}', 'delivery', '{delivery}',
             'create', '{digest_a}', '1.0.0', '1', 'accepted', '2026-08-01 00:00:00+00'),
            ('{workspace}', gen_random_uuid(), '{owner}', 'delivery', '{delivery}',
             'update', '{digest_b}', '1.0.0', '1', 'accepted', '2026-12-15 00:00:00+00');
        INSERT INTO security_event (workspace_id, actor_user_id, event_code, severity, occurred_at)
          VALUES
            ('{workspace}', '{owner}', 'auth.old', 'info', '2026-08-01 00:00:00+00'),
            ('{workspace}', '{owner}', 'auth.fresh', 'info', '2026-12-15 00:00:00+00');
    """, env)

    # 30-day payload compatibility window.
    sql("""
        INSERT INTO sync_payload_compatibility (payload_version, client_version, is_current,
                                                deprecated_at, supported_until)
          VALUES ('1', '1.0.0', false, '2026-11-01 00:00:00+00', '2026-11-15 00:00:00+00');
    """, env, "23514")
    sql("""
        INSERT INTO sync_payload_compatibility (payload_version, client_version, is_current,
                                                deprecated_at)
          VALUES ('1', '1.0.0', false, '2026-11-01 00:00:00+00');
        INSERT INTO sync_payload_compatibility (payload_version, client_version, is_current)
          VALUES ('2', '2.0.0', true);
    """, env)
    sql("""
        INSERT INTO sync_payload_compatibility (payload_version, client_version, is_current)
          VALUES ('3', '3.0.0', true);
    """, env, "23505")

    # Save an old cursor, insert two expired feed markers, run clean-up job.
    old_cursor = sql("""
        INSERT INTO sync_change_feed (workspace_id, entity_type, entity_id, change_kind,
                                      entity_revision, occurred_at)
          VALUES ('{workspace}', 'delivery', '{delivery}', 'upsert', 1, '2026-08-01 00:00:00+00')
          RETURNING cursor_seq;
    """, env)
    sql("""
        INSERT INTO sync_change_feed (workspace_id, entity_type, entity_id, change_kind,
                                      entity_revision, occurred_at)
          VALUES ('{workspace}', 'delivery', '{delivery}', 'upsert', 2, '2026-08-02 00:00:00+00');
    """, env)
    sql(f"SELECT advance_sync_client_cursor('{{workspace}}', '{{membership}}', 'dev-1', {old_cursor})", env)
    sql("SELECT advance_sync_client_cursor('{workspace}', '{membership}', 'dev-1', 0)", env, "23514")
    sql("SELECT cleanup_expired_technical_records('2026-12-20 00:00:00+00')", env)
    assert sql("SELECT count(*) FROM sync_operation_outcome", env) == "1"
    assert sql("SELECT count(*) FROM security_event", env) == "1"
    assert sql("SELECT count(*) FROM sync_payload_compatibility WHERE payload_version = '1' AND retired_at IS NOT NULL", env) == "1"
    assert sql("SELECT refresh_required FROM check_sync_cursor_status('{workspace}', '{membership}', 'dev-1')", env) == "t"

    # Correction vs deletion lifecycle markers.
    sql("""
        UPDATE delivery SET destination_name = 'Co-op Corrected', revision = revision + 1
        WHERE id = '{delivery}';
        BEGIN;
        INSERT INTO delivery (id, workspace_id, campaign_id, destination_name)
          VALUES ('{delivery_delete}', '{workspace}', '{campaign_main}', 'Temporary');
        INSERT INTO transport_record (workspace_id, delivery_id, driver_worker_id, vehicle_reference)
          VALUES ('{workspace}', '{delivery_delete}', '{worker}', 'TRK-TMP');
        INSERT INTO olive_batch (workspace_id, delivery_id, property_id, parcel_id, collection_origin)
          VALUES ('{workspace}', '{delivery_delete}', '{property}', '{parcel}', 'Origin');
        COMMIT;
        SELECT delete_delivery_if_unencumbered('{workspace}', '{delivery_delete}');
    """, env)
    assert sql("""
        SELECT count(*) FROM sync_change_feed
        WHERE entity_type = 'delivery' AND entity_id = '{delivery}' AND change_kind = 'upsert'
    """, env) != "0"
    assert sql("""
        SELECT count(*) FROM sync_change_feed
        WHERE entity_type = 'delivery' AND entity_id = '{delivery_delete}' AND change_kind = 'delete'
    """, env) == "1"


def check_concurrent_reservation(stmt_holder, stmt_contender, env, schema):
    holder_name = f"{schema}_holder"
    contender_name = f"{schema}_contender"
    holder = subprocess.Popen(
        PSQL, env=dict(env, PGAPPNAME=holder_name), text=True,
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
    )
    contender = None
    try:
        holder.stdin.write(f"BEGIN;\n{stmt_holder.format_map(FIXTURES)};\n")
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
                raise AssertionError("The first campaign start did not hold its lock")
            time.sleep(0.05)
        contender = subprocess.Popen(
            PSQL + ["-c", stmt_contender.format_map(FIXTURES)],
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
                raise AssertionError("A writer exited before blocking on the property reservation lock")
            time.sleep(0.05)
        else:
            raise AssertionError("The contender never waited on the property reservation lock")
        _, holder_error = holder.communicate("COMMIT;\n", timeout=10)
        assert holder.returncode == 0, holder_error
        _, contender_error = contender.communicate(timeout=10)
        assert contender.returncode and "ERROR:  23P01:" in contender_error, contender_error
    finally:
        for process in (holder, contender):
            if process is not None and process.poll() is None:
                process.kill()
                process.communicate()


def check_execution_reservations(env, schema):
    # Campaign without coverage cannot start.
    sql("""
        UPDATE harvest_campaign
        SET lifecycle_status = 'in_progress', actual_start_date = DATE '2026-12-01'
        WHERE id = '{campaign_empty}';
    """, env, "23514")

    # Whole property vs parcel A on the same property must serialise and reject the contender.
    sql("""
        UPDATE campaign_coverage
        SET property_id = '{property}', parcel_id = NULL
        WHERE campaign_id = '{campaign_whole}';
    """, env)
    check_concurrent_reservation(
        "UPDATE harvest_campaign SET lifecycle_status = 'in_progress', actual_start_date = DATE '2026-12-01' WHERE id = '{campaign_whole}'",
        "UPDATE harvest_campaign SET lifecycle_status = 'in_progress', actual_start_date = DATE '2026-12-01' WHERE id = '{campaign_parcel_a}'",
        env, schema,
    )
    # Close campaign_whole so its whole-property reservation is released before parcel tests.
    sql("""
        UPDATE harvest_campaign
          SET lifecycle_status = 'closed', actual_end_date = DATE '2026-12-05'
          WHERE id = '{campaign_whole}';
    """, env)
    # Two campaigns competing for the same parcel B must serialise and reject the contender.
    check_concurrent_reservation(
        "UPDATE harvest_campaign SET lifecycle_status = 'in_progress', actual_start_date = DATE '2026-12-01' WHERE id = '{campaign_parcel_b}'",
        "UPDATE harvest_campaign SET lifecycle_status = 'in_progress', actual_start_date = DATE '2026-12-01' WHERE id = '{campaign_parcel_c}'",
        env, schema,
    )
    # Distinct parcel A on the same property is allowed concurrently with parcel B.
    sql("""
        UPDATE harvest_campaign
          SET lifecycle_status = 'in_progress', actual_start_date = DATE '2026-12-01'
          WHERE id = '{campaign_parcel_a}';
    """, env)
    # Closing campaign_parcel_b releases its reservation so campaign_parcel_c can start.
    sql("""
        UPDATE harvest_campaign
          SET lifecycle_status = 'closed', actual_end_date = DATE '2026-12-15'
          WHERE id = '{campaign_parcel_b}';
        UPDATE harvest_campaign
          SET lifecycle_status = 'in_progress', actual_start_date = DATE '2026-12-16'
          WHERE id = '{campaign_parcel_c}';
    """, env)


def check_rollback(env):
    for migration in reversed(P5_MIGRATIONS):
        apply(migration / "rollback.sql", env)
    assert sql("""
        SELECT count(*) FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND ((table_name = 'worker' AND column_name = 'notes')
            OR (table_name = 'olive_batch' AND column_name IN ('reported_variety', 'harvesting_method'))
            OR (table_name = 'ticket_valuation' AND column_name IN ('reported_date', 'source_reference', 'observations')))
    """, env) == "0"
    for migration in reversed(P32_MIGRATIONS):
        apply(migration / "rollback.sql", env)
    assert sql("SELECT count(*) FROM pg_tables WHERE schemaname = current_schema()", env) == "19"
    for migration in reversed(P31_MIGRATIONS):
        apply(migration / "rollback.sql", env)
    assert sql("SELECT count(*) FROM pg_tables WHERE schemaname = current_schema()", env) == "0"
    for migration in ALL_MIGRATIONS:
        apply(migration / "migration.sql", env)
    assert sql("SELECT count(*) FROM pg_tables WHERE schemaname = current_schema()", env) == "42"
    assert sql("""
        SELECT count(*) FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'ticket_valuation'
          AND column_name = 'reported_date'
    """, env) == "1"


def main():
    if not shutil.which("psql") or not os.environ.get("OLIVETRACK_TEST_DATABASE_URL"):
        raise SystemExit("Set OLIVETRACK_TEST_DATABASE_URL to a disposable database and install psql.")
    base_env = dict(os.environ, PGDATABASE=os.environ["OLIVETRACK_TEST_DATABASE_URL"])
    schema = f"p32_test_{uuid4().hex[:12]}"
    env = dict(base_env, PGOPTIONS=f"-c search_path={schema},public -c statement_timeout=15000")
    sql(f"CREATE SCHEMA {schema}", base_env)
    try:
        for migration in P31_MIGRATIONS + P32_MIGRATIONS:
            apply(migration / "migration.sql", env)
        seed_core(env)
        seed_legacy_valuation(env)
        for migration in P5_MIGRATIONS:
            apply(migration / "migration.sql", env)
        check_p5_contract_migration(env)
        check_deliveries_and_results(env)
        check_documents_files_and_attachments(env)
        check_sync_retention_and_lifecycle(env)
        check_execution_reservations(env, schema)
        check_rollback(env)
        print("Domain migrations, P5 data preservation, constraints, SEC-08, retention and rollback checks passed.")
    finally:
        sql(f"DROP SCHEMA {schema} CASCADE", base_env)


if __name__ == "__main__":
    main()
