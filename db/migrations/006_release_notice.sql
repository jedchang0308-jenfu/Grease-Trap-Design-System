CREATE TABLE grease_trap_core.release_notice (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  revision bigint NOT NULL DEFAULT 0 CHECK (revision >= 0),
  release_id text,
  event_id uuid,
  scope text NOT NULL DEFAULT 'all' CHECK (scope IN ('all','writes')),
  starts_at timestamptz,
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK ((release_id IS NULL AND event_id IS NULL AND starts_at IS NULL AND expires_at IS NULL)
      OR (release_id IS NOT NULL AND event_id IS NOT NULL AND starts_at IS NOT NULL AND expires_at IS NOT NULL
          AND updated_at < starts_at AND starts_at < expires_at AND expires_at <= updated_at + interval '24 hours'))
);
INSERT INTO grease_trap_core.release_notice (singleton) VALUES (true);
REVOKE ALL ON TABLE grease_trap_core.release_notice FROM PUBLIC, jenfu_grease_trap_runtime;
GRANT SELECT (event_id,scope,starts_at,expires_at,updated_at) ON TABLE grease_trap_core.release_notice TO jenfu_grease_trap_runtime;
