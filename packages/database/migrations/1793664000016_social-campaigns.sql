-- Up Migration
CREATE TABLE newbert.lead_forms (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL REFERENCES newbert.workspaces(id),
  title text NOT NULL CHECK(length(title) BETWEEN 2 AND 100),
  owner_label text NOT NULL CHECK(length(owner_label) BETWEEN 2 AND 60),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id,id)
);
CREATE TABLE newbert.lead_responses (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  form_id uuid NOT NULL,
  email text NOT NULL CHECK(length(email) BETWEEN 3 AND 254),
  consent_at timestamptz NOT NULL DEFAULT now(),
  consent_version text NOT NULL DEFAULT 'contact-v1',
  FOREIGN KEY (workspace_id,form_id) REFERENCES newbert.lead_forms(workspace_id,id),
  UNIQUE (form_id,email)
);
CREATE TABLE newbert.social_reels (
  id uuid PRIMARY KEY,
  workspace_id uuid NOT NULL,
  connection_id uuid NOT NULL,
  connection_revision bigint NOT NULL,
  caption text NOT NULL CHECK(length(caption) BETWEEN 1 AND 2000),
  digest text NOT NULL,
  video bytea CHECK(octet_length(video) <= 3000000),
  state text NOT NULL CHECK(state IN ('starting','processing','publishing','published','failed','check_account','cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT now() + interval '20 minutes',
  container_id text, media_id text,
  FOREIGN KEY (workspace_id,connection_id) REFERENCES newbert.instagram_connections(workspace_id,id)
);
CREATE UNIQUE INDEX social_reel_once ON newbert.social_reels(workspace_id,connection_id,digest) WHERE state NOT IN ('cancelled','failed');
CREATE INDEX social_reel_expiry ON newbert.social_reels(expires_at) WHERE video IS NOT NULL;
ALTER TABLE newbert.lead_forms ENABLE ROW LEVEL SECURITY;
ALTER TABLE newbert.lead_forms FORCE ROW LEVEL SECURITY;
ALTER TABLE newbert.lead_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE newbert.lead_responses FORCE ROW LEVEL SECURITY;
ALTER TABLE newbert.social_reels ENABLE ROW LEVEL SECURITY;
ALTER TABLE newbert.social_reels FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON newbert.lead_forms USING(workspace_id=newbert.current_workspace_id()) WITH CHECK(workspace_id=newbert.current_workspace_id());
CREATE POLICY tenant_isolation ON newbert.lead_responses USING(workspace_id=newbert.current_workspace_id()) WITH CHECK(workspace_id=newbert.current_workspace_id());
CREATE POLICY tenant_isolation ON newbert.social_reels USING(workspace_id=newbert.current_workspace_id()) WITH CHECK(workspace_id=newbert.current_workspace_id());
GRANT SELECT, INSERT ON newbert.lead_forms,newbert.lead_responses,newbert.social_reels TO newbert_runtime;
GRANT DELETE ON newbert.lead_responses TO newbert_runtime;
GRANT UPDATE(active) ON newbert.lead_forms TO newbert_runtime;
GRANT UPDATE(state,container_id,media_id,video) ON newbert.social_reels TO newbert_runtime;
-- Only expose routing metadata for due work. The API rechecks authorization under tenant isolation.
CREATE POLICY pending_dispatch ON newbert.social_reels FOR SELECT TO newbert_worker USING(state IN ('starting','processing','publishing') OR expires_at<=now() AND video IS NOT NULL);
GRANT SELECT(id, workspace_id, state, expires_at, created_at) ON newbert.social_reels TO newbert_worker;
-- Down Migration
-- Deliberately retain campaign data. Destructive rollbacks require an operator-reviewed plan.
