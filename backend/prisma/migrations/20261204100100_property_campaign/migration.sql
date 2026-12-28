-- OliveTrack P3.1: properties, parcels, campaign coverage, and scoped grants.
BEGIN;

CREATE TYPE campaign_status AS ENUM ('planned', 'in_progress', 'closed');

CREATE TABLE property (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    name TEXT NOT NULL,
    textual_location TEXT NOT NULL,
    declared_area_ha DECIMAL(24, 10),
    olive_varieties JSONB,
    archived_at TIMESTAMPTZ(3),
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT property_pkey PRIMARY KEY (id),
    CONSTRAINT property_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT property_area_ck CHECK (declared_area_ha > 0),
    CONSTRAINT property_revision_ck CHECK (revision > 0)
);

CREATE TABLE harvest_campaign (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    name TEXT NOT NULL,
    planned_start_date DATE NOT NULL,
    actual_start_date DATE,
    actual_end_date DATE,
    archived_at TIMESTAMPTZ(3),
    lifecycle_status campaign_status DEFAULT 'planned' NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT harvest_campaign_pkey PRIMARY KEY (id),
    CONSTRAINT harvest_campaign_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT harvest_campaign_lifecycle_ck CHECK ((lifecycle_status = 'planned' AND actual_start_date IS NULL AND actual_end_date IS NULL)
        OR (lifecycle_status = 'in_progress' AND actual_start_date IS NOT NULL AND actual_end_date IS NULL)
        OR (lifecycle_status = 'closed' AND actual_start_date IS NOT NULL AND actual_end_date IS NOT NULL
            AND actual_end_date >= actual_start_date)),
    CONSTRAINT harvest_campaign_revision_ck CHECK (revision > 0)
);

CREATE TABLE access_grant (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    membership_id UUID NOT NULL,
    operation_code TEXT NOT NULL,
    property_id UUID NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT access_grant_pkey PRIMARY KEY (id),
    CONSTRAINT access_grant_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT access_grant_scope_key UNIQUE (membership_id, operation_code, property_id),
    CONSTRAINT access_grant_operation_ck CHECK (btrim(operation_code) <> ''),
    CONSTRAINT access_grant_revision_ck CHECK (revision > 0)
);

CREATE TABLE parcel (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    property_id UUID NOT NULL,
    name TEXT NOT NULL,
    declared_area_ha DECIMAL(24, 10),
    olive_varieties JSONB,
    archived_at TIMESTAMPTZ(3),
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT parcel_pkey PRIMARY KEY (id),
    CONSTRAINT parcel_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT parcel_property_identity_key UNIQUE (workspace_id, property_id, id),
    CONSTRAINT parcel_area_ck CHECK (declared_area_ha > 0),
    CONSTRAINT parcel_revision_ck CHECK (revision > 0)
);

CREATE TABLE campaign_coverage (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    campaign_id UUID NOT NULL,
    property_id UUID NOT NULL,
    parcel_id UUID,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT campaign_coverage_pkey PRIMARY KEY (id),
    CONSTRAINT campaign_coverage_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT campaign_coverage_revision_ck CHECK (revision > 0)
);

ALTER TABLE property ADD CONSTRAINT property_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE property ADD CONSTRAINT property_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE harvest_campaign ADD CONSTRAINT harvest_campaign_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE harvest_campaign ADD CONSTRAINT harvest_campaign_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX harvest_campaign_start_idx ON harvest_campaign (workspace_id, planned_start_date);

ALTER TABLE access_grant ADD CONSTRAINT access_grant_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE access_grant ADD CONSTRAINT access_grant_membership_fk
    FOREIGN KEY (workspace_id, membership_id) REFERENCES workspace_membership (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE access_grant ADD CONSTRAINT access_grant_property_fk
    FOREIGN KEY (workspace_id, property_id) REFERENCES property (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX access_grant_property_idx ON access_grant (workspace_id, property_id);

ALTER TABLE parcel ADD CONSTRAINT parcel_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE parcel ADD CONSTRAINT parcel_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE parcel ADD CONSTRAINT parcel_property_fk
    FOREIGN KEY (workspace_id, property_id) REFERENCES property (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE campaign_coverage ADD CONSTRAINT campaign_coverage_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE campaign_coverage ADD CONSTRAINT campaign_coverage_campaign_fk
    FOREIGN KEY (workspace_id, campaign_id) REFERENCES harvest_campaign (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE campaign_coverage ADD CONSTRAINT campaign_coverage_property_fk
    FOREIGN KEY (workspace_id, property_id) REFERENCES property (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE campaign_coverage ADD CONSTRAINT campaign_coverage_parcel_fk
    FOREIGN KEY (workspace_id, property_id, parcel_id) REFERENCES parcel (workspace_id, property_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX campaign_coverage_area_idx ON campaign_coverage (workspace_id, property_id, parcel_id);
CREATE UNIQUE INDEX campaign_coverage_whole_key ON campaign_coverage (workspace_id, campaign_id, property_id) WHERE parcel_id IS NULL;
CREATE UNIQUE INDEX campaign_coverage_parcel_key ON campaign_coverage (workspace_id, campaign_id, property_id, parcel_id) WHERE parcel_id IS NOT NULL;

CREATE FUNCTION validate_campaign_status_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.lifecycle_status <> 'planned' THEN
            RAISE EXCEPTION 'A campaign must be created as planned' USING ERRCODE = '23514';
        END IF;
    ELSIF OLD.lifecycle_status <> NEW.lifecycle_status AND NOT (
        (OLD.lifecycle_status = 'planned' AND NEW.lifecycle_status = 'in_progress')
        OR (OLD.lifecycle_status = 'in_progress' AND NEW.lifecycle_status = 'closed')
        OR (OLD.lifecycle_status = 'closed' AND NEW.lifecycle_status = 'in_progress')
    ) THEN
        RAISE EXCEPTION 'Invalid campaign state transition from % to %', OLD.lifecycle_status, NEW.lifecycle_status
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER harvest_campaign_status_transition
    BEFORE INSERT OR UPDATE OF lifecycle_status ON harvest_campaign
    FOR EACH ROW EXECUTE FUNCTION validate_campaign_status_transition();

COMMIT;
