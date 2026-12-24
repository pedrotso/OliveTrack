-- OliveTrack P3.2: stored files, documents, templates, versions, signatures, renditions, and source attachments.
BEGIN;

CREATE TYPE document_origin AS ENUM ('uploaded', 'generated');

CREATE TABLE stored_file (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    storage_key TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    media_type TEXT NOT NULL,
    byte_size INTEGER NOT NULL,
    content_hash TEXT,
    available_at TIMESTAMPTZ(3),
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT stored_file_pkey PRIMARY KEY (id),
    CONSTRAINT stored_file_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT stored_file_storage_key_key UNIQUE (storage_key),
    CONSTRAINT stored_file_storage_key_ck CHECK (btrim(storage_key) <> ''),
    CONSTRAINT stored_file_filename_ck CHECK (btrim(original_filename) <> ''),
    CONSTRAINT stored_file_media_type_ck CHECK (
        media_type IN ('application/pdf', 'image/jpeg', 'image/png')
    ),
    CONSTRAINT stored_file_byte_size_ck CHECK (byte_size > 0 AND byte_size <= 10000000),
    CONSTRAINT stored_file_content_hash_ck CHECK (
        content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$'
    ),
    CONSTRAINT stored_file_revision_ck CHECK (revision > 0)
);

CREATE TABLE document (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    worker_id UUID NOT NULL,
    title TEXT NOT NULL,
    document_category TEXT NOT NULL,
    form_type TEXT,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT document_pkey PRIMARY KEY (id),
    CONSTRAINT document_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT document_worker_identity_key UNIQUE (workspace_id, worker_id, id),
    CONSTRAINT document_title_ck CHECK (btrim(title) <> ''),
    CONSTRAINT document_category_ck CHECK (btrim(document_category) <> ''),
    CONSTRAINT document_form_type_ck CHECK (form_type IS NULL OR btrim(form_type) <> ''),
    CONSTRAINT document_revision_ck CHECK (revision > 0)
);

CREATE TABLE document_template (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    name TEXT NOT NULL,
    document_category TEXT NOT NULL,
    template_file_id UUID NOT NULL,
    field_schema JSONB NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT document_template_pkey PRIMARY KEY (id),
    CONSTRAINT document_template_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT document_template_name_ck CHECK (btrim(name) <> ''),
    CONSTRAINT document_template_category_ck CHECK (btrim(document_category) <> ''),
    CONSTRAINT document_template_field_schema_ck CHECK (jsonb_typeof(field_schema) = 'object'),
    CONSTRAINT document_template_revision_ck CHECK (revision > 0)
);

CREATE TABLE document_version (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    document_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    version_number INTEGER NOT NULL,
    source_file_id UUID NOT NULL,
    origin_kind document_origin NOT NULL,
    template_id UUID,
    template_revision INTEGER,
    input_snapshot JSONB,
    is_withdrawn BOOLEAN DEFAULT false NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT document_version_pkey PRIMARY KEY (id),
    CONSTRAINT document_version_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT document_version_document_key UNIQUE (workspace_id, document_id),
    CONSTRAINT document_version_document_worker_key UNIQUE (workspace_id, worker_id, document_id),
    CONSTRAINT document_version_worker_identity_key UNIQUE (workspace_id, worker_id, id),
    CONSTRAINT document_version_number_ck CHECK (version_number > 0),
    CONSTRAINT document_version_origin_snapshot_ck CHECK (
        (origin_kind = 'uploaded'
            AND template_id IS NULL
            AND template_revision IS NULL
            AND input_snapshot IS NULL)
        OR (origin_kind = 'generated'
            AND template_id IS NOT NULL
            AND template_revision IS NOT NULL
            AND template_revision > 0
            AND input_snapshot IS NOT NULL
            AND jsonb_typeof(input_snapshot) = 'object')
    ),
    CONSTRAINT document_version_revision_ck CHECK (revision > 0)
);

CREATE TABLE worker_signature (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    version_id UUID NOT NULL,
    initiated_by_user_id UUID NOT NULL,
    signature_file_id UUID NOT NULL,
    client_signed_at TIMESTAMPTZ(3) NOT NULL,
    capture_timezone TEXT NOT NULL,
    server_accepted_at TIMESTAMPTZ(3) NOT NULL,
    form_response TEXT,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT worker_signature_pkey PRIMARY KEY (id),
    CONSTRAINT worker_signature_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT worker_signature_worker_version_key UNIQUE (workspace_id, worker_id, version_id),
    CONSTRAINT worker_signature_capture_timezone_ck CHECK (btrim(capture_timezone) <> ''),
    CONSTRAINT worker_signature_revision_ck CHECK (revision > 0)
);

CREATE TABLE document_rendition (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    version_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    stored_file_id UUID NOT NULL,
    generated_at TIMESTAMPTZ(3) NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT document_rendition_pkey PRIMARY KEY (id),
    CONSTRAINT document_rendition_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT document_rendition_worker_version_key UNIQUE (workspace_id, worker_id, version_id),
    CONSTRAINT document_rendition_revision_ck CHECK (revision > 0)
);

CREATE TABLE source_attachment (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    stored_file_id UUID NOT NULL,
    ticket_id UUID,
    analysis_id UUID,
    valuation_id UUID,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT source_attachment_pkey PRIMARY KEY (id),
    CONSTRAINT source_attachment_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT source_attachment_stored_file_key UNIQUE (workspace_id, stored_file_id),
    CONSTRAINT source_attachment_single_target_ck CHECK (
        num_nonnulls(ticket_id, analysis_id, valuation_id) = 1
    ),
    CONSTRAINT source_attachment_revision_ck CHECK (revision > 0)
);

-- Foreign keys and indexes.
ALTER TABLE stored_file ADD CONSTRAINT stored_file_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE stored_file ADD CONSTRAINT stored_file_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE document ADD CONSTRAINT document_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document ADD CONSTRAINT document_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document ADD CONSTRAINT document_worker_fk
    FOREIGN KEY (workspace_id, worker_id) REFERENCES worker (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE document_template ADD CONSTRAINT document_template_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document_template ADD CONSTRAINT document_template_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document_template ADD CONSTRAINT document_template_template_file_fk
    FOREIGN KEY (workspace_id, template_file_id) REFERENCES stored_file (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE document_version ADD CONSTRAINT document_version_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document_version ADD CONSTRAINT document_version_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document_version ADD CONSTRAINT document_version_document_fk
    FOREIGN KEY (workspace_id, worker_id, document_id) REFERENCES document (workspace_id, worker_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document_version ADD CONSTRAINT document_version_source_file_fk
    FOREIGN KEY (workspace_id, source_file_id) REFERENCES stored_file (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document_version ADD CONSTRAINT document_version_template_fk
    FOREIGN KEY (workspace_id, template_id) REFERENCES document_template (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE worker_signature ADD CONSTRAINT worker_signature_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE worker_signature ADD CONSTRAINT worker_signature_version_fk
    FOREIGN KEY (workspace_id, worker_id, version_id) REFERENCES document_version (workspace_id, worker_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE worker_signature ADD CONSTRAINT worker_signature_initiated_by_user_fk
    FOREIGN KEY (initiated_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE worker_signature ADD CONSTRAINT worker_signature_signature_file_fk
    FOREIGN KEY (workspace_id, signature_file_id) REFERENCES stored_file (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE document_rendition ADD CONSTRAINT document_rendition_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document_rendition ADD CONSTRAINT document_rendition_signature_fk
    FOREIGN KEY (workspace_id, worker_id, version_id)
    REFERENCES worker_signature (workspace_id, worker_id, version_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE document_rendition ADD CONSTRAINT document_rendition_stored_file_fk
    FOREIGN KEY (workspace_id, stored_file_id) REFERENCES stored_file (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE source_attachment ADD CONSTRAINT source_attachment_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE source_attachment ADD CONSTRAINT source_attachment_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE source_attachment ADD CONSTRAINT source_attachment_stored_file_fk
    FOREIGN KEY (workspace_id, stored_file_id) REFERENCES stored_file (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE source_attachment ADD CONSTRAINT source_attachment_ticket_fk
    FOREIGN KEY (workspace_id, ticket_id) REFERENCES weighing_ticket (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE source_attachment ADD CONSTRAINT source_attachment_analysis_fk
    FOREIGN KEY (workspace_id, analysis_id) REFERENCES yield_analysis (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE source_attachment ADD CONSTRAINT source_attachment_valuation_fk
    FOREIGN KEY (workspace_id, valuation_id) REFERENCES ticket_valuation (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

CREATE INDEX source_attachment_ticket_idx
    ON source_attachment (workspace_id, ticket_id) WHERE ticket_id IS NOT NULL;
CREATE INDEX source_attachment_analysis_idx
    ON source_attachment (workspace_id, analysis_id) WHERE analysis_id IS NOT NULL;
CREATE INDEX source_attachment_valuation_idx
    ON source_attachment (workspace_id, valuation_id) WHERE valuation_id IS NOT NULL;

-- Document worker ownership is immutable after creation.
CREATE FUNCTION prevent_document_worker_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.worker_id IS DISTINCT FROM OLD.worker_id THEN
        RAISE EXCEPTION 'Document worker_id cannot change after acceptance'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER document_worker_immutable
    BEFORE UPDATE OF worker_id ON document
    FOR EACH ROW EXECUTE FUNCTION prevent_document_worker_change();

-- SEC-08 & BR-044: file readiness, digest verification, and immutability of accepted source files.
CREATE FUNCTION validate_file_ready_and_digest() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_file_id UUID;
    v_require_digest BOOLEAN := FALSE;
    v_require_pdf BOOLEAN := FALSE;
    v_available_at TIMESTAMPTZ(3);
    v_content_hash TEXT;
    v_media_type TEXT;
    v_template_revision INTEGER;
BEGIN
    IF TG_TABLE_NAME = 'document_version' THEN
        v_file_id := NEW.source_file_id;
        v_require_digest := TRUE;
    ELSIF TG_TABLE_NAME = 'document_template' THEN
        v_file_id := NEW.template_file_id;
    ELSIF TG_TABLE_NAME = 'worker_signature' THEN
        v_file_id := NEW.signature_file_id;
    ELSIF TG_TABLE_NAME = 'document_rendition' THEN
        v_file_id := NEW.stored_file_id;
        v_require_pdf := TRUE;
    ELSIF TG_TABLE_NAME = 'source_attachment' THEN
        v_file_id := NEW.stored_file_id;
    END IF;

    SELECT sf.available_at, sf.content_hash, sf.media_type
      INTO v_available_at, v_content_hash, v_media_type
    FROM stored_file sf
    WHERE sf.workspace_id = NEW.workspace_id
      AND sf.id = v_file_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Referenced stored_file % does not exist in workspace %',
            v_file_id, NEW.workspace_id
            USING ERRCODE = '23503';
    END IF;

    IF v_available_at IS NULL THEN
        RAISE EXCEPTION 'Stored file % is not available yet (BR-044)', v_file_id
            USING ERRCODE = '23514';
    END IF;

    IF v_require_digest AND v_content_hash IS NULL THEN
        RAISE EXCEPTION 'Document source file % requires a verified content_hash (SEC-08)', v_file_id
            USING ERRCODE = '23514';
    END IF;

    IF v_require_pdf AND v_media_type <> 'application/pdf' THEN
        RAISE EXCEPTION 'Document rendition file % must be application/pdf', v_file_id
            USING ERRCODE = '23514';
    END IF;

    IF TG_TABLE_NAME = 'document_version' AND TG_OP = 'INSERT' THEN
      IF NEW.origin_kind = 'generated' THEN
        SELECT dt.revision INTO v_template_revision
        FROM document_template dt
        WHERE dt.workspace_id = NEW.workspace_id
          AND dt.id = NEW.template_id
        FOR SHARE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Referenced document_template % does not exist in workspace %',
                NEW.template_id, NEW.workspace_id
                USING ERRCODE = '23503';
        END IF;

        IF NEW.template_revision <> v_template_revision THEN
            RAISE EXCEPTION 'Generated DocumentVersion template_revision (%) must match current template revision (%)',
                NEW.template_revision, v_template_revision
                USING ERRCODE = '23514';
        END IF;
      END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER document_version_source_check
    BEFORE INSERT OR UPDATE OF source_file_id ON document_version
    FOR EACH ROW EXECUTE FUNCTION validate_file_ready_and_digest();

CREATE TRIGGER document_template_file_check
    BEFORE INSERT OR UPDATE OF template_file_id ON document_template
    FOR EACH ROW EXECUTE FUNCTION validate_file_ready_and_digest();

CREATE TRIGGER worker_signature_file_check
    BEFORE INSERT OR UPDATE OF signature_file_id ON worker_signature
    FOR EACH ROW EXECUTE FUNCTION validate_file_ready_and_digest();

CREATE TRIGGER document_rendition_file_check
    BEFORE INSERT OR UPDATE OF stored_file_id ON document_rendition
    FOR EACH ROW EXECUTE FUNCTION validate_file_ready_and_digest();

CREATE TRIGGER source_attachment_file_check
    BEFORE INSERT OR UPDATE OF stored_file_id ON source_attachment
    FOR EACH ROW EXECUTE FUNCTION validate_file_ready_and_digest();

-- Preserve immutable source identity and frozen template snapshots on existing DocumentVersion rows.
CREATE FUNCTION protect_document_version_snapshot() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF (NEW.document_id, NEW.worker_id, NEW.version_number, NEW.source_file_id,
        NEW.origin_kind, NEW.template_id, NEW.template_revision, NEW.input_snapshot)
       IS DISTINCT FROM
       (OLD.document_id, OLD.worker_id, OLD.version_number, OLD.source_file_id,
        OLD.origin_kind, OLD.template_id, OLD.template_revision, OLD.input_snapshot)
    THEN
        RAISE EXCEPTION 'Accepted DocumentVersion source identity and template snapshot are immutable; use replacement'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER document_version_snapshot_immutable
    BEFORE UPDATE ON document_version
    FOR EACH ROW EXECUTE FUNCTION protect_document_version_snapshot();

-- Protect SEC-08 integrity metadata on stored_file rows linked as accepted document sources.
CREATE FUNCTION protect_referenced_source_file() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF (NEW.storage_key, NEW.media_type, NEW.byte_size, NEW.content_hash)
       IS DISTINCT FROM
       (OLD.storage_key, OLD.media_type, OLD.byte_size, OLD.content_hash)
       OR (OLD.available_at IS NOT NULL AND NEW.available_at IS NULL)
    THEN
        IF EXISTS (
            SELECT 1 FROM document_version dv
            WHERE dv.workspace_id = OLD.workspace_id
              AND dv.source_file_id = OLD.id
        ) THEN
            RAISE EXCEPTION 'Integrity metadata for accepted document source file % is immutable (SEC-08)',
                OLD.id
                USING ERRCODE = '23514';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER stored_file_source_immutable
    BEFORE UPDATE ON stored_file
    FOR EACH ROW EXECUTE FUNCTION protect_referenced_source_file();

-- Helper to delete a stored_file row only when no database table references it anymore.
CREATE FUNCTION delete_unreferenced_stored_file(p_workspace_id UUID, p_file_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql AS $$
BEGIN
    IF p_file_id IS NULL THEN
        RETURN FALSE;
    END IF;

    IF EXISTS (SELECT 1 FROM document_version WHERE workspace_id = p_workspace_id AND source_file_id = p_file_id)
       OR EXISTS (SELECT 1 FROM worker_signature WHERE workspace_id = p_workspace_id AND signature_file_id = p_file_id)
       OR EXISTS (SELECT 1 FROM document_rendition WHERE workspace_id = p_workspace_id AND stored_file_id = p_file_id)
       OR EXISTS (SELECT 1 FROM source_attachment WHERE workspace_id = p_workspace_id AND stored_file_id = p_file_id)
       OR EXISTS (SELECT 1 FROM document_template WHERE workspace_id = p_workspace_id AND template_file_id = p_file_id)
    THEN
        RETURN FALSE;
    END IF;

    DELETE FROM stored_file
    WHERE workspace_id = p_workspace_id AND id = p_file_id;
    RETURN FOUND;
END;
$$;

-- Current-only document replacement (BR-026, BR-044, SEC-08).
-- Atomically removes superseded renditions, signatures, version, and unreferenced file rows.
CREATE FUNCTION replace_document_version(
    p_workspace_id UUID,
    p_document_id UUID,
    p_new_version_id UUID,
    p_source_file_id UUID,
    p_origin_kind document_origin,
    p_created_by_user_id UUID DEFAULT NULL,
    p_template_id UUID DEFAULT NULL,
    p_template_revision INTEGER DEFAULT NULL,
    p_input_snapshot JSONB DEFAULT NULL
)
RETURNS TABLE (new_version_id UUID, new_version_number INTEGER, removed_file_ids UUID[])
LANGUAGE plpgsql AS $$
DECLARE
    v_worker_id UUID;
    v_old_version_id UUID;
    v_old_version_number INTEGER := 0;
    v_old_source_file_id UUID;
    v_old_sig_file_ids UUID[] := ARRAY[]::UUID[];
    v_old_rend_file_ids UUID[] := ARRAY[]::UUID[];
    v_candidate_files UUID[] := ARRAY[]::UUID[];
    v_removed_files UUID[] := ARRAY[]::UUID[];
    v_file_id UUID;
    v_available_at TIMESTAMPTZ(3);
    v_content_hash TEXT;
BEGIN
    SELECT d.worker_id INTO v_worker_id
    FROM document d
    WHERE d.workspace_id = p_workspace_id
      AND d.id = p_document_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Document % not found in workspace %', p_document_id, p_workspace_id
            USING ERRCODE = '23503';
    END IF;

    -- Validate the replacement file before touching any existing version, signature, or rendition.
    SELECT sf.available_at, sf.content_hash
      INTO v_available_at, v_content_hash
    FROM stored_file sf
    WHERE sf.workspace_id = p_workspace_id
      AND sf.id = p_source_file_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Replacement stored_file % not found in workspace %',
            p_source_file_id, p_workspace_id
            USING ERRCODE = '23503';
    END IF;

    IF v_available_at IS NULL THEN
        RAISE EXCEPTION 'Replacement stored_file % is not available yet (BR-044)', p_source_file_id
            USING ERRCODE = '23514';
    END IF;

    IF v_content_hash IS NULL THEN
        RAISE EXCEPTION 'Replacement stored_file % requires a verified content_hash (SEC-08)',
            p_source_file_id
            USING ERRCODE = '23514';
    END IF;

    SELECT dv.id, dv.version_number, dv.source_file_id
      INTO v_old_version_id, v_old_version_number, v_old_source_file_id
    FROM document_version dv
    WHERE dv.workspace_id = p_workspace_id
      AND dv.document_id = p_document_id
    FOR UPDATE;

    IF FOUND THEN
        IF v_old_source_file_id = p_source_file_id THEN
            RAISE EXCEPTION 'Replacement must reference a new stored_file identity'
                USING ERRCODE = '23514';
        END IF;

        SELECT COALESCE(array_agg(dr.stored_file_id), ARRAY[]::UUID[])
          INTO v_old_rend_file_ids
        FROM document_rendition dr
        WHERE dr.workspace_id = p_workspace_id
          AND dr.version_id = v_old_version_id;

        SELECT COALESCE(array_agg(ws.signature_file_id), ARRAY[]::UUID[])
          INTO v_old_sig_file_ids
        FROM worker_signature ws
        WHERE ws.workspace_id = p_workspace_id
          AND ws.version_id = v_old_version_id;

        DELETE FROM document_rendition
        WHERE workspace_id = p_workspace_id
          AND version_id = v_old_version_id;

        DELETE FROM worker_signature
        WHERE workspace_id = p_workspace_id
          AND version_id = v_old_version_id;

        DELETE FROM document_version
        WHERE workspace_id = p_workspace_id
          AND id = v_old_version_id;

        v_candidate_files := v_old_rend_file_ids || v_old_sig_file_ids || ARRAY[v_old_source_file_id];
    END IF;

    new_version_id := COALESCE(p_new_version_id, gen_random_uuid());
    new_version_number := COALESCE(v_old_version_number, 0) + 1;

    INSERT INTO document_version (
        id, workspace_id, created_by_user_id, document_id, worker_id,
        version_number, source_file_id, origin_kind,
        template_id, template_revision, input_snapshot
    ) VALUES (
        new_version_id, p_workspace_id, p_created_by_user_id, p_document_id, v_worker_id,
        new_version_number, p_source_file_id, p_origin_kind,
        p_template_id, p_template_revision, p_input_snapshot
    );

    UPDATE document
    SET revision = revision + 1,
        updated_at = CURRENT_TIMESTAMP
    WHERE workspace_id = p_workspace_id
      AND id = p_document_id;

    FOREACH v_file_id IN ARRAY v_candidate_files LOOP
        IF delete_unreferenced_stored_file(p_workspace_id, v_file_id) THEN
            v_removed_files := array_append(v_removed_files, v_file_id);
        END IF;
    END LOOP;

    removed_file_ids := v_removed_files;
    RETURN NEXT;
END;
$$;

-- Current-only source attachment file replacement (BR-034, Q-AT-02).
CREATE FUNCTION replace_source_attachment_file(
    p_workspace_id UUID,
    p_attachment_id UUID,
    p_new_stored_file_id UUID
)
RETURNS UUID
LANGUAGE plpgsql AS $$
DECLARE
    v_old_file_id UUID;
    v_available_at TIMESTAMPTZ(3);
BEGIN
    SELECT sa.stored_file_id INTO v_old_file_id
    FROM source_attachment sa
    WHERE sa.workspace_id = p_workspace_id
      AND sa.id = p_attachment_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'SourceAttachment % not found in workspace %',
            p_attachment_id, p_workspace_id
            USING ERRCODE = '23503';
    END IF;

    SELECT sf.available_at INTO v_available_at
    FROM stored_file sf
    WHERE sf.workspace_id = p_workspace_id
      AND sf.id = p_new_stored_file_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Replacement stored_file % not found in workspace %',
            p_new_stored_file_id, p_workspace_id
            USING ERRCODE = '23503';
    END IF;

    IF v_available_at IS NULL THEN
        RAISE EXCEPTION 'Replacement stored_file % is not available yet (BR-044)', p_new_stored_file_id
            USING ERRCODE = '23514';
    END IF;

    UPDATE source_attachment
    SET stored_file_id = p_new_stored_file_id,
        revision = revision + 1,
        updated_at = CURRENT_TIMESTAMP
    WHERE workspace_id = p_workspace_id
      AND id = p_attachment_id;

    IF delete_unreferenced_stored_file(p_workspace_id, v_old_file_id) THEN
        RETURN v_old_file_id;
    END IF;
    RETURN NULL;
END;
$$;

COMMIT;
