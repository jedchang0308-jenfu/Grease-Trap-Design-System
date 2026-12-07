-- Local-only forward compatibility; preserve legacy source numbers without renumbering.
DO $local_guard$
BEGIN
 IF current_database() !~ '^(grease_[a-z0-9_]+|jenfu_local_[a-z0-9_]+)$' THEN
  RAISE EXCEPTION 'Legacy local import requires a nonproduction local database';
 END IF;
END;
$local_guard$;
ALTER TABLE grease_trap_core.cases DROP CONSTRAINT cases_case_no_check;
ALTER TABLE grease_trap_core.cases ADD CONSTRAINT cases_case_no_check
 CHECK (case_no ~ '^GTC-([0-9]{6}-[0-9]{2}|[0-9]{8}-[0-9]{6})$');
