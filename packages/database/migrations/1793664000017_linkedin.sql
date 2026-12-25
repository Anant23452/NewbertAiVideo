-- Up Migration
-- Use an independent authorization slot so simultaneous Instagram and LinkedIn
-- redirects cannot consume one another's state. Only the encrypted grant persists.
CREATE TABLE newbert.linkedin_accounts (
  workspace_id uuid PRIMARY KEY REFERENCES newbert.workspaces(id),
  id uuid NOT NULL UNIQUE,
  revision bigint NOT NULL DEFAULT 1,
  member_id text UNIQUE,
  display_name text,
  envelope jsonb,
  expires_at timestamptz,
  grant_config text,
  auth_hash text,
  session_hash text,
  auth_config text,
  auth_generation uuid,
  auth_until timestamptz,
  attempt_start timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 1,
  UNIQUE (workspace_id,id),
  CHECK ((member_id IS NULL) = (envelope IS NULL))
);
CREATE TABLE newbert.linkedin_deliveries (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  account_id uuid NOT NULL,
  revision bigint NOT NULL,
  caption text NOT NULL CHECK(length(caption) BETWEEN 1 AND 2000),
  digest text NOT NULL,
  video bytea CHECK(octet_length(video) BETWEEN 76800 AND 3000000),
  state text NOT NULL CHECK(state IN ('starting','uploading','processing','publishing','published','failed','cancelled','check_account')),
  created_at timestamptz NOT NULL DEFAULT now(),
  changed_at timestamptz NOT NULL DEFAULT now(),
  video_urn text,
  post_urn text,
  FOREIGN KEY (workspace_id,account_id) REFERENCES newbert.linkedin_accounts(workspace_id,id)
);
CREATE UNIQUE INDEX linkedin_approved_once ON newbert.linkedin_deliveries(workspace_id,digest)
  WHERE state NOT IN ('failed','cancelled');
CREATE INDEX linkedin_pending ON newbert.linkedin_deliveries(changed_at)
  WHERE state IN ('starting','uploading','processing','publishing');
ALTER TABLE newbert.linkedin_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE newbert.linkedin_accounts FORCE ROW LEVEL SECURITY;
ALTER TABLE newbert.linkedin_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE newbert.linkedin_deliveries FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON newbert.linkedin_accounts USING (workspace_id=newbert.current_workspace_id()) WITH CHECK (workspace_id=newbert.current_workspace_id());
CREATE POLICY tenant_isolation ON newbert.linkedin_deliveries USING (workspace_id=newbert.current_workspace_id()) WITH CHECK (workspace_id=newbert.current_workspace_id());
GRANT SELECT,INSERT,UPDATE ON newbert.linkedin_accounts TO newbert_runtime;
GRANT SELECT,INSERT ON newbert.linkedin_deliveries TO newbert_runtime;
GRANT UPDATE(state,changed_at,video,video_urn,post_urn) ON newbert.linkedin_deliveries TO newbert_runtime;
CREATE POLICY linkedin_dispatch ON newbert.linkedin_deliveries FOR SELECT TO newbert_worker USING (state IN ('starting','uploading','processing','publishing'));
GRANT SELECT (id,workspace_id,changed_at,state) ON newbert.linkedin_deliveries TO newbert_worker;
-- Down Migration
-- Preserve existing grants and delivery history pending an operator-reviewed rollback.
