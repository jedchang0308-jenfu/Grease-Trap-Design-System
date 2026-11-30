CREATE TABLE grease_trap_core.sessions (
  token_hash text PRIMARY KEY,
  principal_id text NOT NULL,
  employee_id text NOT NULL,
  assignment_version bigint NOT NULL CHECK (assignment_version > 0),
  expires_at timestamptz NOT NULL
);
CREATE INDEX sessions_by_principal ON grease_trap_core.sessions (principal_id);
CREATE INDEX sessions_by_expiry ON grease_trap_core.sessions (expires_at);
GRANT SELECT,INSERT,UPDATE,DELETE ON grease_trap_core.cases TO jenfu_grease_trap_runtime;
GRANT SELECT,INSERT ON grease_trap_core.case_revisions TO jenfu_grease_trap_runtime;
GRANT SELECT,INSERT,UPDATE ON grease_trap_core.case_number_counters TO jenfu_grease_trap_runtime;
GRANT SELECT, INSERT, DELETE ON grease_trap_core.sessions TO jenfu_grease_trap_runtime;

-- The consumer and both publishers use the same per-principal transaction fence.
CREATE FUNCTION grease_trap_contract.invalidate_principal_sessions_v1(target text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE affected integer;
BEGIN
  IF target IS NULL OR target = '' THEN RAISE EXCEPTION 'missing principal'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('grease-trap:principal:' || target, 0));
  DELETE FROM grease_trap_core.sessions WHERE principal_id = target;
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$fn$;
REVOKE ALL ON FUNCTION grease_trap_contract.invalidate_principal_sessions_v1(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION grease_trap_contract.invalidate_principal_sessions_v1(text)
  TO jenfu_platform_migrator, jenfu_orgmaster_migrator;
