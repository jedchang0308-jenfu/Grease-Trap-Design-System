ALTER TABLE grease_trap_core.sessions
  ADD COLUMN session_mode text NOT NULL DEFAULT 'integrated' CHECK (session_mode IN ('standalone','integrated')),
  ADD COLUMN case_access boolean NOT NULL DEFAULT true,
  ADD COLUMN identity_source text NOT NULL DEFAULT 'platform',
  ADD COLUMN identity_issuer text;

-- Accepted writes record the authenticated identity and actual persisted version.
CREATE TABLE grease_trap_core.case_activity (
  case_group_id uuid NOT NULL, revision_no integer NOT NULL, version integer NOT NULL,
  operation text NOT NULL, principal_id text NOT NULL, identity_source text NOT NULL,
  identity_issuer text, recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX case_activity_by_case ON grease_trap_core.case_activity(case_group_id,version);
GRANT INSERT ON grease_trap_core.case_activity TO jenfu_grease_trap_runtime;
CREATE FUNCTION grease_trap_core.record_case_actor() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
DECLARE item grease_trap_core.cases; actor text := current_setting('grease.actor', true);
BEGIN
  IF nullif(actor,'') IS NOT NULL THEN
    IF TG_OP='DELETE' THEN item := OLD; ELSE item := NEW; END IF;
    INSERT INTO grease_trap_core.case_activity(case_group_id,revision_no,version,operation,principal_id,identity_source,identity_issuer)
    VALUES(item.case_group_id,item.revision_no,item.version,TG_OP,actor,current_setting('grease.source'),nullif(current_setting('grease.issuer'),''));
  END IF;
  RETURN NULL;
END;
$fn$;
CREATE TRIGGER record_case_actor AFTER INSERT OR UPDATE OR DELETE ON grease_trap_core.cases
FOR EACH ROW EXECUTE FUNCTION grease_trap_core.record_case_actor();
