-- Keep expiring sessions finite while admitting explicitly revocable local sessions.
ALTER TABLE grease_trap_core.sessions
  ALTER COLUMN expires_at DROP NOT NULL,
  ADD COLUMN persistence_mode text NOT NULL DEFAULT 'finite'
    CHECK (persistence_mode IN ('finite', 'local-unbounded')),
  ADD CONSTRAINT sessions_persistence_expiry_check CHECK (
    (persistence_mode = 'finite' AND expires_at IS NOT NULL) OR
    (persistence_mode = 'local-unbounded' AND expires_at IS NULL)
  );

DROP INDEX grease_trap_core.sessions_by_expiry;
CREATE INDEX sessions_by_expiry ON grease_trap_core.sessions (expires_at)
  WHERE expires_at IS NOT NULL;
