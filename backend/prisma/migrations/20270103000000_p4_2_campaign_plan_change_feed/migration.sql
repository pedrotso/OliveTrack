CREATE TRIGGER harvest_campaign_sync_change_marker
    AFTER INSERT OR UPDATE OR DELETE ON harvest_campaign
    FOR EACH ROW EXECUTE FUNCTION record_sync_change_marker();

INSERT INTO sync_change_feed (workspace_id, entity_type, entity_id, change_kind, entity_revision, occurred_at, expires_at)
SELECT workspace_id, 'harvest_campaign', id, 'upsert', revision, now_ms, add_utc_days(now_ms, 90)
FROM harvest_campaign, (SELECT CURRENT_TIMESTAMP(3)::timestamptz(3) AS now_ms) AS clock;

CREATE TRIGGER work_plan_sync_change_marker
    AFTER INSERT OR UPDATE OR DELETE ON work_plan
    FOR EACH ROW EXECUTE FUNCTION record_sync_change_marker();

INSERT INTO sync_change_feed (workspace_id, entity_type, entity_id, change_kind, entity_revision, occurred_at, expires_at)
SELECT workspace_id, 'work_plan', id, 'upsert', revision, now_ms, add_utc_days(now_ms, 90)
FROM work_plan, (SELECT CURRENT_TIMESTAMP(3)::timestamptz(3) AS now_ms) AS clock;
