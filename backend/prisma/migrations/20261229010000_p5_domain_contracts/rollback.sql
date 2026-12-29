-- For disposable databases only; apply forward migrations for managed databases.
BEGIN;

ALTER TABLE ticket_valuation
    DROP COLUMN observations,
    DROP COLUMN source_reference,
    DROP COLUMN reported_date;

ALTER TABLE olive_batch
    DROP COLUMN harvesting_method,
    DROP COLUMN reported_variety;

ALTER TABLE worker
    DROP COLUMN notes;

COMMIT;
