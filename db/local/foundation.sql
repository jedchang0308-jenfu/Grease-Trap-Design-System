-- Explicit local-only bootstrap, never part of the deployment migration chain.
DO $body$
BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_grease_trap_migrator') THEN CREATE ROLE jenfu_grease_trap_migrator NOLOGIN; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_grease_trap_runtime') THEN CREATE ROLE jenfu_grease_trap_runtime NOLOGIN; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_platform_migrator') THEN CREATE ROLE jenfu_platform_migrator NOLOGIN; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='jenfu_orgmaster_migrator') THEN CREATE ROLE jenfu_orgmaster_migrator NOLOGIN; END IF;
END;
$body$;
CREATE SCHEMA IF NOT EXISTS grease_trap_core AUTHORIZATION jenfu_grease_trap_migrator;
CREATE SCHEMA IF NOT EXISTS grease_trap_contract AUTHORIZATION jenfu_grease_trap_migrator;
GRANT USAGE ON SCHEMA grease_trap_core,grease_trap_contract TO jenfu_grease_trap_runtime;
GRANT USAGE ON SCHEMA grease_trap_contract TO jenfu_platform_migrator,jenfu_orgmaster_migrator;
