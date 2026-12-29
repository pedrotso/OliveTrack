-- P5: preserve required source details that were missing from the initial schema.
-- reported_date stays nullable for existing valuations whose source date is unknown.
BEGIN;

ALTER TABLE worker
    ADD COLUMN notes TEXT;

ALTER TABLE olive_batch
    ADD COLUMN reported_variety TEXT,
    ADD COLUMN harvesting_method TEXT;

ALTER TABLE ticket_valuation
    ADD COLUMN reported_date DATE,
    ADD COLUMN source_reference TEXT,
    ADD COLUMN observations TEXT;

COMMIT;
