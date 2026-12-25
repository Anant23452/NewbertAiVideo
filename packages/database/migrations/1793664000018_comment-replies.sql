-- Up Migration
CREATE TABLE newbert.comment_rules(
 workspace_id uuid PRIMARY KEY REFERENCES newbert.workspaces(id),
 connection_id uuid,
 remote_id text,
 keyword text NOT NULL CHECK(length(keyword) BETWEEN 2 AND 32),
 message text NOT NULL CHECK(length(message) BETWEEN 1 AND 400),
 link text NOT NULL CHECK(link LIKE 'https://%' AND length(link)<=500),
 enabled boolean NOT NULL DEFAULT false,
 activated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(NOT enabled OR (remote_id IS NOT NULL AND connection_id IS NOT NULL)),
 FOREIGN KEY(workspace_id,connection_id) REFERENCES newbert.instagram_connections(workspace_id,id)
);
CREATE UNIQUE INDEX comment_active_account ON newbert.comment_rules(remote_id) WHERE enabled;
CREATE TABLE newbert.comment_receipts(
 workspace_id uuid NOT NULL REFERENCES newbert.workspaces(id),
 event_hash text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 status text NOT NULL CHECK(status IN ('pending','sent','failed','uncertain')),
 PRIMARY KEY(workspace_id,event_hash)
);
CREATE INDEX comment_recent ON newbert.comment_receipts(workspace_id,created_at);
ALTER TABLE newbert.comment_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE newbert.comment_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE newbert.comment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE newbert.comment_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant ON newbert.comment_rules TO newbert_runtime USING (workspace_id=newbert.current_workspace_id()) WITH CHECK(workspace_id=newbert.current_workspace_id());
CREATE POLICY tenant ON newbert.comment_receipts TO newbert_runtime USING (workspace_id=newbert.current_workspace_id()) WITH CHECK(workspace_id=newbert.current_workspace_id());
CREATE POLICY dispatch ON newbert.comment_rules FOR SELECT TO newbert_worker USING(enabled);
GRANT SELECT,INSERT,UPDATE ON newbert.comment_rules TO newbert_runtime;
GRANT SELECT,INSERT ON newbert.comment_receipts TO newbert_runtime;
GRANT UPDATE(status) ON newbert.comment_receipts TO newbert_runtime;
GRANT SELECT(workspace_id,remote_id,enabled) ON newbert.comment_rules TO newbert_worker;
CREATE FUNCTION newbert.disable_comment_rule() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.status <> 'active' THEN
  UPDATE newbert.comment_rules SET enabled=false WHERE workspace_id=NEW.workspace_id AND connection_id=NEW.id;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER disable_comment_rule AFTER UPDATE OF status ON newbert.instagram_connections FOR EACH ROW EXECUTE FUNCTION newbert.disable_comment_rule();
-- Down Migration
-- Retain delivery receipts for duplicate prevention. Forward-only.
DO $$ BEGIN RAISE EXCEPTION 'Restore only from a reviewed backup'; END $$;
