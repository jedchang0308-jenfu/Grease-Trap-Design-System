-- Older sessions have no verified generation. Require fresh SSO instead of
-- binding them to whichever generation happens to be current on migration.
ALTER TABLE grease_trap_core.sessions
  ADD COLUMN principal_auth_epoch bigint
  CHECK (principal_auth_epoch BETWEEN 0 AND 9007199254740991);
