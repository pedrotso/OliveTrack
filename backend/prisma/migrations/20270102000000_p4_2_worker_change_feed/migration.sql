CREATE OR REPLACE FUNCTION record_sync_change_marker() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_workspace_id UUID;
    v_entity_id UUID;
    v_revision INTEGER;
    v_kind sync_change_kind;
    v_now TIMESTAMPTZ(3) := CURRENT_TIMESTAMP(3);
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_workspace_id := OLD.workspace_id;
        v_entity_id := OLD.id;
        v_revision := OLD.revision;
        v_kind := 'delete';
    ELSE
        v_workspace_id := NEW.workspace_id;
        v_entity_id := NEW.id;
        v_revision := NEW.revision;
        v_kind := 'upsert';
    END IF;

    -- Cursor numbers are assigned on insert but only visible on commit. Without this lock a device
    -- could read number 6 before number 5 commits, and then never receive number 5.
    PERFORM pg_advisory_xact_lock(hashtextextended('sync_change_feed:' || v_workspace_id::text, 0));

    INSERT INTO sync_change_feed (
        workspace_id, entity_type, entity_id, change_kind,
        entity_revision, occurred_at, expires_at
    ) VALUES (
        v_workspace_id, TG_TABLE_NAME, v_entity_id, v_kind,
        v_revision, v_now, add_utc_days(v_now, 90)
    );

    RETURN NULL;
END;
$$;

CREATE TRIGGER worker_sync_change_marker
    AFTER INSERT OR UPDATE OR DELETE ON worker
    FOR EACH ROW EXECUTE FUNCTION record_sync_change_marker();

-- Workers that already exist would otherwise never reach a device through a pull.
INSERT INTO sync_change_feed (workspace_id, entity_type, entity_id, change_kind, entity_revision, occurred_at, expires_at)
SELECT workspace_id, 'worker', id, 'upsert', revision, now_ms, add_utc_days(now_ms, 90)
FROM worker, (SELECT CURRENT_TIMESTAMP(3)::timestamptz(3) AS now_ms) AS clock;
