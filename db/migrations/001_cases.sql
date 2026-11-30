-- Apply with the application's migrator identity, never the runtime identity.

CREATE TABLE grease_trap_core.case_number_counters (
  number_date char(6) PRIMARY KEY,
  last_number integer NOT NULL CHECK (last_number BETWEEN 1 AND 99)
);

CREATE TABLE grease_trap_core.cases (
  case_group_id uuid PRIMARY KEY,
  case_no text NOT NULL UNIQUE CHECK (case_no ~ '^GTC-[0-9]{6}-[0-9]{2}$'),
  revision_no integer NOT NULL CHECK (revision_no BETWEEN 1 AND 10000),
  version integer NOT NULL CHECK (version BETWEEN 1 AND 1000000),
  updated_at timestamptz NOT NULL,
  document jsonb NOT NULL,
  CHECK (document->>'caseGroupId' = case_group_id::text),
  CHECK (document->>'caseNo' = case_no),
  CHECK ((document->>'revisionNo')::integer = revision_no),
  CHECK ((document->>'version')::integer = version)
);
CREATE INDEX cases_updated_at ON grease_trap_core.cases (updated_at DESC, case_group_id);

CREATE TABLE grease_trap_core.case_revisions (
  case_group_id uuid NOT NULL REFERENCES grease_trap_core.cases(case_group_id) ON DELETE CASCADE,
  revision_no integer NOT NULL CHECK (revision_no BETWEEN 1 AND 10000),
  record_id uuid NOT NULL UNIQUE,
  document jsonb NOT NULL,
  PRIMARY KEY (case_group_id, revision_no),
  CHECK (document->>'caseGroupId' = case_group_id::text),
  CHECK ((document->>'revisionNo')::integer = revision_no),
  CHECK (document->>'id' = record_id::text)
);

-- Runtime may append/read archives and cascade-delete a case. UPDATE is rejected
-- even if a future broad table grant is mistakenly added.
CREATE FUNCTION grease_trap_core.reject_revision_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Case revisions are immutable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER immutable_case_revision BEFORE UPDATE ON grease_trap_core.case_revisions
FOR EACH ROW EXECUTE FUNCTION grease_trap_core.reject_revision_update();

REVOKE ALL ON ALL TABLES IN SCHEMA grease_trap_core FROM PUBLIC;
REVOKE ALL ON FUNCTION grease_trap_core.reject_revision_update() FROM PUBLIC;
