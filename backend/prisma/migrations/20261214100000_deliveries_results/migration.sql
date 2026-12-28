-- OliveTrack P3.2: deliveries, transport, source batches, tickets, analyses, and valuations.
BEGIN;

CREATE TYPE delivery_status AS ENUM ('in_transport', 'delivered', 'cancelled');
CREATE TYPE valuation_status AS ENUM ('provisional', 'final');

CREATE TABLE delivery (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    campaign_id UUID NOT NULL,
    destination_name TEXT NOT NULL,
    delivered_at TIMESTAMPTZ(3),
    cancelled_at TIMESTAMPTZ(3),
    cancelled_by_user_id UUID,
    cancellation_reason TEXT,
    delivery_status delivery_status DEFAULT 'in_transport' NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT delivery_pkey PRIMARY KEY (id),
    CONSTRAINT delivery_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT delivery_destination_ck CHECK (btrim(destination_name) <> ''),
    CONSTRAINT delivery_status_ck CHECK (
        (delivery_status = 'in_transport'
            AND delivered_at IS NULL
            AND cancelled_at IS NULL
            AND cancelled_by_user_id IS NULL
            AND cancellation_reason IS NULL)
        OR (delivery_status = 'delivered'
            AND delivered_at IS NOT NULL
            AND cancelled_at IS NULL
            AND cancelled_by_user_id IS NULL
            AND cancellation_reason IS NULL)
        OR (delivery_status = 'cancelled'
            AND cancelled_at IS NOT NULL
            AND cancelled_by_user_id IS NOT NULL
            AND nullif(btrim(cancellation_reason), '') IS NOT NULL)
    ),
    CONSTRAINT delivery_revision_ck CHECK (revision > 0)
);

CREATE TABLE transport_record (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    delivery_id UUID NOT NULL,
    driver_worker_id UUID NOT NULL,
    vehicle_reference TEXT NOT NULL,
    departure_at TIMESTAMPTZ(3),
    transport_document_reference TEXT,
    declared_origin_property_id UUID,
    declared_origin_parcel_id UUID,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT transport_record_pkey PRIMARY KEY (id),
    CONSTRAINT transport_record_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT transport_record_delivery_key UNIQUE (workspace_id, delivery_id),
    CONSTRAINT transport_record_vehicle_ck CHECK (btrim(vehicle_reference) <> ''),
    CONSTRAINT transport_record_declared_origin_ck CHECK (
        declared_origin_parcel_id IS NULL OR declared_origin_property_id IS NOT NULL
    ),
    CONSTRAINT transport_record_revision_ck CHECK (revision > 0)
);

CREATE TABLE olive_batch (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    delivery_id UUID NOT NULL,
    property_id UUID NOT NULL,
    parcel_id UUID,
    collection_origin TEXT NOT NULL,
    known_weight_kg DECIMAL(24, 10),
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT olive_batch_pkey PRIMARY KEY (id),
    CONSTRAINT olive_batch_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT olive_batch_origin_ck CHECK (btrim(collection_origin) <> ''),
    CONSTRAINT olive_batch_weight_ck CHECK (known_weight_kg IS NULL OR known_weight_kg > 0),
    CONSTRAINT olive_batch_revision_ck CHECK (revision > 0)
);

CREATE TABLE weighing_ticket (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    delivery_id UUID NOT NULL,
    assigned_weight_kg DECIMAL(24, 10),
    reported_weights JSONB,
    source_metadata JSONB,
    source_date DATE,
    reported_duration_seconds INTEGER,
    weighing_started_at TIMESTAMPTZ(3),
    weighing_ended_at TIMESTAMPTZ(3),
    excess_time_value DECIMAL(24, 10),
    excess_time_unit TEXT,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT weighing_ticket_pkey PRIMARY KEY (id),
    CONSTRAINT weighing_ticket_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT weighing_ticket_delivery_key UNIQUE (workspace_id, delivery_id),
    CONSTRAINT weighing_ticket_assigned_weight_ck CHECK (assigned_weight_kg IS NULL OR assigned_weight_kg >= 0),
    CONSTRAINT weighing_ticket_duration_ck CHECK (reported_duration_seconds IS NULL OR reported_duration_seconds >= 0),
    CONSTRAINT weighing_ticket_interval_ck CHECK (
        weighing_started_at IS NULL OR weighing_ended_at IS NULL OR weighing_ended_at >= weighing_started_at
    ),
    CONSTRAINT weighing_ticket_excess_time_ck CHECK (
        (excess_time_value IS NULL) = (excess_time_unit IS NULL)
        AND (excess_time_value IS NULL OR (excess_time_value >= 0 AND btrim(excess_time_unit) <> ''))
    ),
    CONSTRAINT weighing_ticket_reported_weights_ck CHECK (
        reported_weights IS NULL OR jsonb_typeof(reported_weights) IN ('object', 'array')
    ),
    CONSTRAINT weighing_ticket_source_metadata_ck CHECK (
        source_metadata IS NULL OR jsonb_typeof(source_metadata) = 'object'
    ),
    CONSTRAINT weighing_ticket_revision_ck CHECK (revision > 0)
);

CREATE TABLE ticket_adjustment (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    ticket_id UUID NOT NULL,
    adjustment_type TEXT NOT NULL,
    reported_value DECIMAL(24, 10) NOT NULL,
    unit TEXT NOT NULL,
    application_status TEXT,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT ticket_adjustment_pkey PRIMARY KEY (id),
    CONSTRAINT ticket_adjustment_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT ticket_adjustment_type_ck CHECK (btrim(adjustment_type) <> ''),
    CONSTRAINT ticket_adjustment_unit_ck CHECK (btrim(unit) <> ''),
    CONSTRAINT ticket_adjustment_eur_scale_ck CHECK (
        upper(btrim(unit)) <> 'EUR' OR reported_value = round(reported_value, 2)
    ),
    CONSTRAINT ticket_adjustment_revision_ck CHECK (revision > 0)
);

CREATE TABLE yield_analysis (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    delivery_id UUID NOT NULL,
    yield_percentage DECIMAL(24, 10) NOT NULL,
    analysis_date DATE,
    source_metadata JSONB,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT yield_analysis_pkey PRIMARY KEY (id),
    CONSTRAINT yield_analysis_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT yield_analysis_delivery_key UNIQUE (workspace_id, delivery_id),
    CONSTRAINT yield_analysis_percentage_ck CHECK (yield_percentage >= 0 AND yield_percentage <= 100),
    CONSTRAINT yield_analysis_source_metadata_ck CHECK (
        source_metadata IS NULL OR jsonb_typeof(source_metadata) = 'object'
    ),
    CONSTRAINT yield_analysis_revision_ck CHECK (revision > 0)
);

CREATE TABLE ticket_valuation (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    created_by_user_id UUID,
    ticket_id UUID NOT NULL,
    amount DECIMAL(20, 2) NOT NULL,
    currency TEXT NOT NULL,
    valuation_status valuation_status NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT ticket_valuation_pkey PRIMARY KEY (id),
    CONSTRAINT ticket_valuation_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT ticket_valuation_ticket_key UNIQUE (workspace_id, ticket_id),
    CONSTRAINT ticket_valuation_amount_ck CHECK (amount >= 0),
    CONSTRAINT ticket_valuation_currency_ck CHECK (
        currency = upper(btrim(currency)) AND currency ~ '^[A-Z]{3}$'
    ),
    CONSTRAINT ticket_valuation_revision_ck CHECK (revision > 0)
);

-- Foreign keys and indexes.
ALTER TABLE delivery ADD CONSTRAINT delivery_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE delivery ADD CONSTRAINT delivery_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE delivery ADD CONSTRAINT delivery_campaign_fk
    FOREIGN KEY (workspace_id, campaign_id) REFERENCES harvest_campaign (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE delivery ADD CONSTRAINT delivery_cancelled_by_user_fk
    FOREIGN KEY (cancelled_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX delivery_campaign_idx ON delivery (workspace_id, campaign_id);

ALTER TABLE transport_record ADD CONSTRAINT transport_record_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE transport_record ADD CONSTRAINT transport_record_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE transport_record ADD CONSTRAINT transport_record_delivery_fk
    FOREIGN KEY (workspace_id, delivery_id) REFERENCES delivery (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE transport_record ADD CONSTRAINT transport_record_driver_worker_fk
    FOREIGN KEY (workspace_id, driver_worker_id) REFERENCES worker (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE transport_record ADD CONSTRAINT transport_record_declared_origin_property_fk
    FOREIGN KEY (workspace_id, declared_origin_property_id) REFERENCES property (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE transport_record ADD CONSTRAINT transport_record_declared_origin_parcel_fk
    FOREIGN KEY (workspace_id, declared_origin_property_id, declared_origin_parcel_id)
    REFERENCES parcel (workspace_id, property_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX transport_record_area_idx
    ON transport_record (workspace_id, declared_origin_property_id, declared_origin_parcel_id);

ALTER TABLE olive_batch ADD CONSTRAINT olive_batch_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE olive_batch ADD CONSTRAINT olive_batch_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE olive_batch ADD CONSTRAINT olive_batch_delivery_fk
    FOREIGN KEY (workspace_id, delivery_id) REFERENCES delivery (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE olive_batch ADD CONSTRAINT olive_batch_property_fk
    FOREIGN KEY (workspace_id, property_id) REFERENCES property (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE olive_batch ADD CONSTRAINT olive_batch_parcel_fk
    FOREIGN KEY (workspace_id, property_id, parcel_id) REFERENCES parcel (workspace_id, property_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX olive_batch_area_idx ON olive_batch (workspace_id, property_id, parcel_id);
CREATE INDEX olive_batch_delivery_idx ON olive_batch (workspace_id, delivery_id);

ALTER TABLE weighing_ticket ADD CONSTRAINT weighing_ticket_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE weighing_ticket ADD CONSTRAINT weighing_ticket_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE weighing_ticket ADD CONSTRAINT weighing_ticket_delivery_fk
    FOREIGN KEY (workspace_id, delivery_id) REFERENCES delivery (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE ticket_adjustment ADD CONSTRAINT ticket_adjustment_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE ticket_adjustment ADD CONSTRAINT ticket_adjustment_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE ticket_adjustment ADD CONSTRAINT ticket_adjustment_ticket_fk
    FOREIGN KEY (workspace_id, ticket_id) REFERENCES weighing_ticket (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX ticket_adjustment_ticket_idx ON ticket_adjustment (workspace_id, ticket_id);

ALTER TABLE yield_analysis ADD CONSTRAINT yield_analysis_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE yield_analysis ADD CONSTRAINT yield_analysis_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE yield_analysis ADD CONSTRAINT yield_analysis_delivery_fk
    FOREIGN KEY (workspace_id, delivery_id) REFERENCES delivery (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

ALTER TABLE ticket_valuation ADD CONSTRAINT ticket_valuation_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE ticket_valuation ADD CONSTRAINT ticket_valuation_created_by_user_fk
    FOREIGN KEY (created_by_user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE ticket_valuation ADD CONSTRAINT ticket_valuation_ticket_fk
    FOREIGN KEY (workspace_id, ticket_id) REFERENCES weighing_ticket (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;

-- Delivery lifecycle and chronology triggers (BR-031).
CREATE FUNCTION validate_delivery_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.delivery_status = 'cancelled' THEN
            RAISE EXCEPTION 'A delivery cannot be created directly as cancelled'
                USING ERRCODE = '23514';
        END IF;
    ELSIF OLD.delivery_status = 'cancelled' AND NEW.delivery_status <> 'cancelled' THEN
        RAISE EXCEPTION 'A cancelled delivery cannot be reinstated'
            USING ERRCODE = '23514';
    END IF;

    IF NEW.delivered_at IS NOT NULL AND EXISTS (
        SELECT 1
        FROM transport_record t
        WHERE t.workspace_id = NEW.workspace_id
          AND t.delivery_id = NEW.id
          AND t.departure_at IS NOT NULL
          AND NEW.delivered_at < t.departure_at
    ) THEN
        RAISE EXCEPTION 'Delivery arrival cannot precede transport departure'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER delivery_status_transition
    BEFORE INSERT OR UPDATE OF delivery_status, delivered_at ON delivery
    FOR EACH ROW EXECUTE FUNCTION validate_delivery_transition();

CREATE FUNCTION validate_transport_chronology() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.departure_at IS NOT NULL AND EXISTS (
        SELECT 1
        FROM delivery d
        WHERE d.workspace_id = NEW.workspace_id
          AND d.id = NEW.delivery_id
          AND d.delivered_at IS NOT NULL
          AND d.delivered_at < NEW.departure_at
    ) THEN
        RAISE EXCEPTION 'Transport departure cannot be after delivery arrival'
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER transport_record_chronology
    BEFORE INSERT OR UPDATE OF departure_at, delivery_id ON transport_record
    FOR EACH ROW EXECUTE FUNCTION validate_transport_chronology();

-- Olive batch origins must fall within the delivery campaign coverage (BR-031).
CREATE FUNCTION validate_olive_batch_coverage() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM delivery d
        JOIN campaign_coverage cc
          ON cc.workspace_id = d.workspace_id
         AND cc.campaign_id = d.campaign_id
        WHERE d.workspace_id = NEW.workspace_id
          AND d.id = NEW.delivery_id
          AND cc.property_id = NEW.property_id
          AND (cc.parcel_id IS NULL OR cc.parcel_id = NEW.parcel_id)
    ) THEN
        RAISE EXCEPTION 'OliveBatch origin (property %, parcel %) is outside campaign coverage',
            NEW.property_id, NEW.parcel_id
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER olive_batch_coverage_check
    BEFORE INSERT OR UPDATE OF delivery_id, property_id, parcel_id ON olive_batch
    FOR EACH ROW EXECUTE FUNCTION validate_olive_batch_coverage();

-- Cancelled deliveries accept no new tickets or analyses.
CREATE FUNCTION reject_result_on_cancelled_delivery() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_status delivery_status;
BEGIN
    SELECT d.delivery_status INTO v_status
    FROM delivery d
    WHERE d.workspace_id = NEW.workspace_id
      AND d.id = NEW.delivery_id
    FOR SHARE;

    IF v_status = 'cancelled' THEN
        RAISE EXCEPTION 'Cancelled delivery % does not accept new % records',
            NEW.delivery_id, TG_TABLE_NAME
            USING ERRCODE = '23514';
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER weighing_ticket_parent_active
    BEFORE INSERT ON weighing_ticket
    FOR EACH ROW EXECUTE FUNCTION reject_result_on_cancelled_delivery();

CREATE TRIGGER yield_analysis_parent_active
    BEFORE INSERT ON yield_analysis
    FOR EACH ROW EXECUTE FUNCTION reject_result_on_cancelled_delivery();

-- Deferred minimum-child checks: every committed delivery has 1 transport_record and >= 1 olive_batch.
CREATE FUNCTION assert_delivery_minimum_children(p_workspace_id UUID, p_delivery_id UUID)
RETURNS VOID
LANGUAGE plpgsql AS $$
DECLARE
    v_transport_count BIGINT;
    v_batch_count BIGINT;
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM delivery d
        WHERE d.workspace_id = p_workspace_id
          AND d.id = p_delivery_id
    ) THEN
        RETURN;
    END IF;

    SELECT count(*) INTO v_transport_count
    FROM transport_record t
    WHERE t.workspace_id = p_workspace_id
      AND t.delivery_id = p_delivery_id;

    SELECT count(*) INTO v_batch_count
    FROM olive_batch b
    WHERE b.workspace_id = p_workspace_id
      AND b.delivery_id = p_delivery_id;

    IF v_transport_count <> 1 THEN
        RAISE EXCEPTION 'Delivery % must have exactly one transport_record (found %)',
            p_delivery_id, v_transport_count
            USING ERRCODE = '23514';
    END IF;

    IF v_batch_count < 1 THEN
        RAISE EXCEPTION 'Delivery % must have at least one olive_batch',
            p_delivery_id
            USING ERRCODE = '23514';
    END IF;
END;
$$;

CREATE FUNCTION check_delivery_minimum_children() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'delivery' THEN
        PERFORM assert_delivery_minimum_children(
            COALESCE(NEW.workspace_id, OLD.workspace_id),
            COALESCE(NEW.id, OLD.id)
        );
    ELSE
        IF TG_OP = 'UPDATE' AND (OLD.workspace_id, OLD.delivery_id) IS DISTINCT FROM (NEW.workspace_id, NEW.delivery_id) THEN
            PERFORM assert_delivery_minimum_children(OLD.workspace_id, OLD.delivery_id);
        END IF;
        PERFORM assert_delivery_minimum_children(
            COALESCE(NEW.workspace_id, OLD.workspace_id),
            COALESCE(NEW.delivery_id, OLD.delivery_id)
        );
    END IF;

    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER delivery_minimum_children_on_delivery
    AFTER INSERT OR UPDATE ON delivery
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_delivery_minimum_children();

CREATE CONSTRAINT TRIGGER delivery_minimum_children_on_transport
    AFTER INSERT OR UPDATE OR DELETE ON transport_record
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_delivery_minimum_children();

CREATE CONSTRAINT TRIGGER delivery_minimum_children_on_batch
    AFTER INSERT OR UPDATE OR DELETE ON olive_batch
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_delivery_minimum_children();

-- Atomic deletion helper for unencumbered deliveries (BR-031).
CREATE FUNCTION delete_delivery_if_unencumbered(p_workspace_id UUID, p_delivery_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM 1 FROM delivery
    WHERE workspace_id = p_workspace_id
      AND id = p_delivery_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    IF EXISTS (
        SELECT 1 FROM weighing_ticket
        WHERE workspace_id = p_workspace_id AND delivery_id = p_delivery_id
    ) OR EXISTS (
        SELECT 1 FROM yield_analysis
        WHERE workspace_id = p_workspace_id AND delivery_id = p_delivery_id
    ) THEN
        RAISE EXCEPTION 'Delivery % cannot be deleted while ticket or analysis records exist',
            p_delivery_id
            USING ERRCODE = '23503';
    END IF;

    DELETE FROM olive_batch
    WHERE workspace_id = p_workspace_id AND delivery_id = p_delivery_id;
    DELETE FROM transport_record
    WHERE workspace_id = p_workspace_id AND delivery_id = p_delivery_id;
    DELETE FROM delivery
    WHERE workspace_id = p_workspace_id AND id = p_delivery_id;

    RETURN TRUE;
END;
$$;

COMMIT;
