-- OliveTrack P3.1: identity and workspace membership.
BEGIN;

CREATE TYPE system_role AS ENUM ('standard', 'technical_administrator');
CREATE TYPE account_status AS ENUM ('pending', 'active', 'disabled');
CREATE TYPE workspace_status AS ENUM ('pending', 'active');
CREATE TYPE workspace_role AS ENUM ('owner', 'manager');
CREATE TYPE access_status AS ENUM ('pending', 'active', 'revoked');
CREATE TYPE invitation_status AS ENUM ('pending', 'accepted', 'revoked', 'expired');

CREATE TABLE app_user (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    name TEXT NOT NULL,
    normalised_email TEXT NOT NULL,
    email_verified_at TIMESTAMPTZ(3),
    provisioned_by_admin_id UUID,
    account_status account_status DEFAULT 'pending' NOT NULL,
    system_role system_role DEFAULT 'standard' NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT app_user_pkey PRIMARY KEY (id),
    CONSTRAINT app_user_normalised_email_key UNIQUE (normalised_email),
    CONSTRAINT app_user_normalised_email_ck CHECK (normalised_email <> '' AND normalised_email = lower(btrim(normalised_email))),
    CONSTRAINT app_user_revision_ck CHECK (revision > 0)
);

CREATE TABLE workspace (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    name TEXT NOT NULL,
    business_timezone TEXT NOT NULL,
    status workspace_status DEFAULT 'pending' NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT workspace_pkey PRIMARY KEY (id),
    CONSTRAINT workspace_business_timezone_ck CHECK (btrim(business_timezone) <> ''),
    CONSTRAINT workspace_revision_ck CHECK (revision > 0)
);

CREATE TABLE workspace_membership (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    user_id UUID NOT NULL,
    workspace_role workspace_role NOT NULL,
    revoked_at TIMESTAMPTZ(3),
    access_status access_status DEFAULT 'pending' NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT workspace_membership_pkey PRIMARY KEY (id),
    CONSTRAINT workspace_membership_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT workspace_membership_workspace_user_key UNIQUE (workspace_id, user_id),
    CONSTRAINT workspace_membership_revocation_ck CHECK ((access_status = 'revoked') = (revoked_at IS NOT NULL)),
    CONSTRAINT workspace_membership_revision_ck CHECK (revision > 0)
);

CREATE TABLE manager_invitation (
    id UUID DEFAULT gen_random_uuid() NOT NULL,
    workspace_id UUID NOT NULL,
    recipient_email TEXT NOT NULL,
    invited_by_user_id UUID NOT NULL,
    accepted_membership_id UUID,
    expires_at TIMESTAMPTZ(3) NOT NULL,
    accepted_at TIMESTAMPTZ(3),
    initial_grants JSONB NOT NULL,
    invitation_status invitation_status DEFAULT 'pending' NOT NULL,
    created_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at TIMESTAMPTZ(3) DEFAULT CURRENT_TIMESTAMP NOT NULL,
    revision INTEGER DEFAULT 1 NOT NULL,
    CONSTRAINT manager_invitation_pkey PRIMARY KEY (id),
    CONSTRAINT manager_invitation_workspace_id_key UNIQUE (workspace_id, id),
    CONSTRAINT manager_invitation_recipient_email_ck CHECK (recipient_email <> '' AND recipient_email = lower(btrim(recipient_email))),
    CONSTRAINT manager_invitation_acceptance_ck CHECK ((invitation_status = 'accepted' AND accepted_membership_id IS NOT NULL AND accepted_at IS NOT NULL AND accepted_at <= expires_at) OR (invitation_status <> 'accepted' AND accepted_membership_id IS NULL AND accepted_at IS NULL)),
    CONSTRAINT manager_invitation_revision_ck CHECK (revision > 0)
);

ALTER TABLE app_user ADD CONSTRAINT app_user_provisioned_by_admin_fk
    FOREIGN KEY (provisioned_by_admin_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;


ALTER TABLE workspace_membership ADD CONSTRAINT workspace_membership_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE workspace_membership ADD CONSTRAINT workspace_membership_user_fk
    FOREIGN KEY (user_id) REFERENCES app_user (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE UNIQUE INDEX workspace_membership_workspace_owner_key ON workspace_membership (workspace_id) WHERE workspace_role = 'owner';
CREATE UNIQUE INDEX workspace_membership_user_owner_key ON workspace_membership (user_id) WHERE workspace_role = 'owner';

ALTER TABLE manager_invitation ADD CONSTRAINT manager_invitation_workspace_fk
    FOREIGN KEY (workspace_id) REFERENCES workspace (id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE manager_invitation ADD CONSTRAINT manager_invitation_invited_by_membership_fk
    FOREIGN KEY (workspace_id, invited_by_user_id) REFERENCES workspace_membership (workspace_id, user_id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE manager_invitation ADD CONSTRAINT manager_invitation_accepted_membership_fk
    FOREIGN KEY (workspace_id, accepted_membership_id) REFERENCES workspace_membership (workspace_id, id)
    ON DELETE RESTRICT ON UPDATE RESTRICT;
CREATE INDEX manager_invitation_recipient_idx ON manager_invitation (workspace_id, recipient_email);

COMMIT;
