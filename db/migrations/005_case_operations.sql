-- A receipt and its case change commit together. No form, report or cookie is copied.
CREATE TABLE grease_trap_core.case_operations (
  operation_id uuid PRIMARY KEY,
  principal_id text NOT NULL,
  identity_source text NOT NULL,
  identity_issuer text NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('committed','deleted','closed')),
  case_group_id uuid,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((outcome = 'closed') = (case_group_id IS NULL))
);
GRANT SELECT, INSERT ON grease_trap_core.case_operations TO jenfu_grease_trap_runtime;
