-- Only installed by the explicit loopback local:prepare entrypoint.
CREATE TABLE IF NOT EXISTS grease_trap_core.local_people (
  id text PRIMARY KEY CHECK (id LIKE 'grease-local:%'), display_name text NOT NULL,
  enabled boolean NOT NULL, case_access boolean NOT NULL
);
GRANT SELECT ON grease_trap_core.local_people TO jenfu_grease_trap_runtime;
INSERT INTO grease_trap_core.local_people(id,display_name,enabled,case_access) VALUES
  ('grease-local:engineer','測試工程師',true,true),
  ('grease-local:admin','本系統管理員',true,false),
  ('grease-local:inactive','已停用測試工程師',false,false)
ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION grease_trap_core.revoke_local_person() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $fn$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('grease-trap:principal:' || OLD.id,0));
  DELETE FROM grease_trap_core.sessions WHERE principal_id=OLD.id AND session_mode='standalone';
  RETURN NULL;
END;
$fn$;
CREATE OR REPLACE TRIGGER revoke_local_person AFTER UPDATE OR DELETE ON grease_trap_core.local_people
FOR EACH ROW EXECUTE FUNCTION grease_trap_core.revoke_local_person();
