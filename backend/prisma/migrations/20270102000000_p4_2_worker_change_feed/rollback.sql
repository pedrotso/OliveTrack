DROP TRIGGER IF EXISTS worker_sync_change_marker ON worker;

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
