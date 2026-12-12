-- Development / disposable environments only. Drops every row introduced by this migration.
BEGIN;
DROP TABLE campaign_coverage;
DROP TABLE parcel;
DROP TABLE access_grant;
DROP TABLE harvest_campaign;
DROP TABLE property;
DROP FUNCTION validate_campaign_status_transition();
DROP TYPE campaign_status;
COMMIT;
