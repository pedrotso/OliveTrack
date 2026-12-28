-- Development / disposable environments only. Drops every row introduced by this migration.
BEGIN;
DROP TABLE manager_invitation;
DROP TABLE workspace_membership;
DROP TABLE workspace;
DROP TABLE app_user;
DROP TYPE invitation_status;
DROP TYPE access_status;
DROP TYPE workspace_role;
DROP TYPE workspace_status;
DROP TYPE account_status;
DROP TYPE system_role;
COMMIT;
