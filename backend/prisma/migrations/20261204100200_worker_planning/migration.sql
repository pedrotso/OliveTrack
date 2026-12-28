-- OliveTrack P3.1: workers, explicit availability, planning, and actual work.
BEGIN;

CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TYPE official_id_type AS ENUM ('dni', 'nie', 'other');
CREATE TYPE attendance_status AS ENUM ('present', 'absent');

CREATE TABLE worker (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    full_name TEXT NOT NULL,
    telephone TEXT NOT NULL,
    official_id_type official_id_type NOT NULL,
    official_id_country TEXT NOT NULL,
    official_id_number TEXT NOT NULL,
    official_id_description TEXT,
    fiscal_id TEXT,
    capability_description TEXT,
    archived_at TIMESTAMPTZ(3),
    can_operate_machinery BOOLEAN DEFAULT false NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT worker_pkey PRIMARY KEY (id),
    CONSTRAINT worker_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT worker_required_text_ck CHECK (btrim(full_name) <> '' AND btrim(telephone) <> ''
        AND btrim(official_id_country) <> '' AND btrim(official_id_number) <> ''),
    CONSTRAINT worker_other_id_ck CHECK ((official_id_type = 'other' AND nullif(btrim(official_id_description), '') IS NOT NULL)
        OR (official_id_type <> 'other' AND official_id_description IS NULL)),
    CONSTRAINT worker_revision_ck CHECK (revision > 0)
);

CREATE TABLE work_plan (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    campaign_id UUID NOT NULL,
    work_date DATE NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT work_plan_pkey PRIMARY KEY (id),
    CONSTRAINT work_plan_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT work_plan_campaign_date_key UNIQUE (workspace_id, campaign_id, work_date),
    CONSTRAINT work_plan_revision_ck CHECK (revision > 0)
);

CREATE TABLE worker_availability (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    membership_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT worker_availability_pkey PRIMARY KEY (id),
    CONSTRAINT worker_availability_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT worker_availability_membership_worker_key UNIQUE (membership_id, worker_id),
    CONSTRAINT worker_availability_revision_ck CHECK (revision > 0)
);

CREATE TABLE planned_assignment (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    plan_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    property_id UUID NOT NULL,
    parcel_id UUID,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT planned_assignment_pkey PRIMARY KEY (id),
    CONSTRAINT planned_assignment_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT planned_assignment_worker_identity_key UNIQUE (workspace_id, worker_id, id),
    CONSTRAINT planned_assignment_revision_ck CHECK (revision > 0)
);

CREATE TABLE daily_attendance (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    worker_id UUID NOT NULL,
    work_date DATE NOT NULL,
    attendance_status attendance_status NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT daily_attendance_pkey PRIMARY KEY (id),
    CONSTRAINT daily_attendance_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT daily_attendance_worker_date_key UNIQUE (workspace_id, worker_id, work_date),
    CONSTRAINT daily_attendance_worker_identity_key UNIQUE (workspace_id, worker_id, id),
    CONSTRAINT daily_attendance_worker_status_identity_key UNIQUE (workspace_id, worker_id, attendance_status, id),
    CONSTRAINT daily_attendance_revision_ck CHECK (revision > 0)
);

CREATE TABLE planned_work_period (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    assignment_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    planned_start TIMESTAMPTZ(3) NOT NULL,
    planned_end TIMESTAMPTZ(3) NOT NULL,
    capture_timezone TEXT NOT NULL,
    task_code TEXT,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT planned_work_period_pkey PRIMARY KEY (id),
    CONSTRAINT planned_work_period_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT planned_work_period_interval_ck CHECK (planned_end > planned_start),
    CONSTRAINT planned_work_period_revision_ck CHECK (revision > 0),
    CONSTRAINT planned_work_period_capture_timezone_ck CHECK (btrim(capture_timezone) <> '')
);

CREATE TABLE planned_break (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    assignment_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    break_start TIMESTAMPTZ(3) NOT NULL,
    break_end TIMESTAMPTZ(3) NOT NULL,
    capture_timezone TEXT NOT NULL,
    counts_as_work BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT planned_break_pkey PRIMARY KEY (id),
    CONSTRAINT planned_break_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT planned_break_interval_ck CHECK (break_end > break_start),
    CONSTRAINT planned_break_revision_ck CHECK (revision > 0),
    CONSTRAINT planned_break_capture_timezone_ck CHECK (btrim(capture_timezone) <> '')
);

CREATE TABLE actual_work_assignment (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    attendance_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    campaign_id UUID NOT NULL,
    property_id UUID NOT NULL,
    parcel_id UUID,
    source_assignment_id UUID,
    attendance_status attendance_status DEFAULT 'present' NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT actual_work_assignment_pkey PRIMARY KEY (id),
    CONSTRAINT actual_work_assignment_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT actual_work_assignment_worker_identity_key UNIQUE (workspace_id, worker_id, id),
    CONSTRAINT actual_work_assignment_present_ck CHECK (attendance_status = 'present'),
    CONSTRAINT actual_work_assignment_revision_ck CHECK (revision > 0)
);

CREATE TABLE work_break (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    attendance_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    break_start TIMESTAMPTZ(3) NOT NULL,
    break_end TIMESTAMPTZ(3) NOT NULL,
    capture_timezone TEXT NOT NULL,
    counts_as_work BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT work_break_pkey PRIMARY KEY (id),
    CONSTRAINT work_break_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT work_break_interval_ck CHECK (break_end > break_start),
    CONSTRAINT work_break_revision_ck CHECK (revision > 0),
    CONSTRAINT work_break_capture_timezone_ck CHECK (btrim(capture_timezone) <> '')
);

CREATE TABLE work_period (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    assignment_id UUID NOT NULL,
    worker_id UUID NOT NULL,
    actual_start TIMESTAMPTZ(3) NOT NULL,
    actual_end TIMESTAMPTZ(3) NOT NULL,
    capture_timezone TEXT NOT NULL,
    task_code TEXT NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT work_period_pkey PRIMARY KEY (id),
    CONSTRAINT work_period_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT work_period_interval_ck CHECK (actual_end > actual_start),
    CONSTRAINT work_period_task_ck CHECK (btrim(task_code) <> ''),
    CONSTRAINT work_period_revision_ck CHECK (revision > 0),
    CONSTRAINT work_period_capture_timezone_ck CHECK (btrim(capture_timezone) <> '')
);

ALTER TABLE worker ADD CONSTRAINT worker_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE worker ADD CONSTRAINT worker_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX worker_official_id_lookup_idx ON worker (
    workspace_id, official_id_type, upper(btrim(official_id_country)),
    upper(regexp_replace(official_id_number, '[[:space:][:punct:]]', '', 'g'))
);

ALTER TABLE work_plan ADD CONSTRAINT work_plan_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE work_plan ADD CONSTRAINT work_plan_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE work_plan ADD CONSTRAINT work_plan_campaign_fk
    FOREIGN KEY (workspace_id, campaign_id) REFERENCES harvest_campaign (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE worker_availability ADD CONSTRAINT worker_availability_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE worker_availability ADD CONSTRAINT worker_availability_membership_fk
    FOREIGN KEY (workspace_id, membership_id) REFERENCES workspace_membership (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE worker_availability ADD CONSTRAINT worker_availability_worker_fk
    FOREIGN KEY (workspace_id, worker_id) REFERENCES worker (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX worker_availability_worker_idx ON worker_availability (workspace_id, worker_id);

ALTER TABLE planned_assignment ADD CONSTRAINT planned_assignment_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE planned_assignment ADD CONSTRAINT planned_assignment_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE planned_assignment ADD CONSTRAINT planned_assignment_plan_fk
    FOREIGN KEY (workspace_id, plan_id) REFERENCES work_plan (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE planned_assignment ADD CONSTRAINT planned_assignment_worker_fk
    FOREIGN KEY (workspace_id, worker_id) REFERENCES worker (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE planned_assignment ADD CONSTRAINT planned_assignment_property_fk
    FOREIGN KEY (workspace_id, property_id) REFERENCES property (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE planned_assignment ADD CONSTRAINT planned_assignment_parcel_fk
    FOREIGN KEY (workspace_id, property_id, parcel_id) REFERENCES parcel (workspace_id, property_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX planned_assignment_area_idx ON planned_assignment (workspace_id, property_id, parcel_id);
CREATE UNIQUE INDEX planned_assignment_whole_key ON planned_assignment (workspace_id, plan_id, worker_id, property_id) WHERE parcel_id IS NULL;
CREATE UNIQUE INDEX planned_assignment_parcel_key ON planned_assignment (workspace_id, plan_id, worker_id, property_id, parcel_id) WHERE parcel_id IS NOT NULL;

ALTER TABLE daily_attendance ADD CONSTRAINT daily_attendance_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE daily_attendance ADD CONSTRAINT daily_attendance_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE daily_attendance ADD CONSTRAINT daily_attendance_worker_fk
    FOREIGN KEY (workspace_id, worker_id) REFERENCES worker (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE planned_work_period ADD CONSTRAINT planned_work_period_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE planned_work_period ADD CONSTRAINT planned_work_period_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE planned_work_period ADD CONSTRAINT planned_work_period_assignment_fk
    FOREIGN KEY (workspace_id, worker_id, assignment_id) REFERENCES planned_assignment (workspace_id, worker_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX planned_work_period_assignment_idx ON planned_work_period (workspace_id, worker_id, assignment_id);
ALTER TABLE planned_work_period ADD CONSTRAINT planned_work_period_no_overlap
    EXCLUDE USING gist (
        workspace_id WITH =,
        worker_id WITH =,
        tstzrange(planned_start, planned_end, '[)') WITH &&
    );

ALTER TABLE planned_break ADD CONSTRAINT planned_break_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE planned_break ADD CONSTRAINT planned_break_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE planned_break ADD CONSTRAINT planned_break_assignment_fk
    FOREIGN KEY (workspace_id, worker_id, assignment_id) REFERENCES planned_assignment (workspace_id, worker_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX planned_break_assignment_idx ON planned_break (workspace_id, worker_id, assignment_id);
ALTER TABLE planned_break ADD CONSTRAINT planned_break_no_overlap
    EXCLUDE USING gist (
        workspace_id WITH =,
        worker_id WITH =,
        tstzrange(break_start, break_end, '[)') WITH &&
    );

ALTER TABLE actual_work_assignment ADD CONSTRAINT actual_work_assignment_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE actual_work_assignment ADD CONSTRAINT actual_work_assignment_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE actual_work_assignment ADD CONSTRAINT actual_work_assignment_attendance_fk
    FOREIGN KEY (workspace_id, worker_id, attendance_status, attendance_id) REFERENCES daily_attendance (workspace_id, worker_id, attendance_status, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE actual_work_assignment ADD CONSTRAINT actual_work_assignment_campaign_fk
    FOREIGN KEY (workspace_id, campaign_id) REFERENCES harvest_campaign (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE actual_work_assignment ADD CONSTRAINT actual_work_assignment_source_assignment_fk
    FOREIGN KEY (workspace_id, worker_id, source_assignment_id) REFERENCES planned_assignment (workspace_id, worker_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE actual_work_assignment ADD CONSTRAINT actual_work_assignment_property_fk
    FOREIGN KEY (workspace_id, property_id) REFERENCES property (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE actual_work_assignment ADD CONSTRAINT actual_work_assignment_parcel_fk
    FOREIGN KEY (workspace_id, property_id, parcel_id) REFERENCES parcel (workspace_id, property_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX actual_work_assignment_area_idx ON actual_work_assignment (workspace_id, property_id, parcel_id);
CREATE INDEX actual_work_assignment_campaign_idx ON actual_work_assignment (workspace_id, campaign_id);
CREATE INDEX actual_work_assignment_source_idx ON actual_work_assignment (workspace_id, worker_id, source_assignment_id);
CREATE UNIQUE INDEX actual_work_assignment_whole_key ON actual_work_assignment (workspace_id, attendance_id, campaign_id, property_id) WHERE parcel_id IS NULL;
CREATE UNIQUE INDEX actual_work_assignment_parcel_key ON actual_work_assignment (workspace_id, attendance_id, campaign_id, property_id, parcel_id) WHERE parcel_id IS NOT NULL;

ALTER TABLE work_break ADD CONSTRAINT work_break_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE work_break ADD CONSTRAINT work_break_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE work_break ADD CONSTRAINT work_break_attendance_fk
    FOREIGN KEY (workspace_id, worker_id, attendance_id) REFERENCES daily_attendance (workspace_id, worker_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX work_break_attendance_idx ON work_break (workspace_id, worker_id, attendance_id);
ALTER TABLE work_break ADD CONSTRAINT work_break_no_overlap
    EXCLUDE USING gist (
        workspace_id WITH =,
        worker_id WITH =,
        tstzrange(break_start, break_end, '[)') WITH &&
    );

ALTER TABLE work_period ADD CONSTRAINT work_period_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE work_period ADD CONSTRAINT work_period_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE work_period ADD CONSTRAINT work_period_assignment_fk
    FOREIGN KEY (workspace_id, worker_id, assignment_id) REFERENCES actual_work_assignment (workspace_id, worker_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX work_period_assignment_idx ON work_period (workspace_id, worker_id, assignment_id);
ALTER TABLE work_period ADD CONSTRAINT work_period_no_overlap
    EXCLUDE USING gist (
        workspace_id WITH =,
        worker_id WITH =,
        tstzrange(actual_start, actual_end, '[)') WITH &&
    );

COMMIT;
