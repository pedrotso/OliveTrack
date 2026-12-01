-- The initial migration remains in place for existing and fresh databases.
BEGIN;
DROP TABLE "applied_mutations";
DROP TABLE "tasks";
COMMIT;
