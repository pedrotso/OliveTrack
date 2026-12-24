-- Development / disposable environments only. Drops every row introduced by this migration.
BEGIN;
DROP TABLE work_period;
DROP TABLE work_break;
DROP TABLE actual_work_assignment;
DROP TABLE planned_break;
DROP TABLE planned_work_period;
DROP TABLE daily_attendance;
DROP TABLE planned_assignment;
DROP TABLE worker_availability;
DROP TABLE work_plan;
DROP TABLE worker;
DROP TYPE attendance_status;
DROP TYPE official_id_type;
-- Retain btree_gist if it was installed or shared outside these tables.
COMMIT;
