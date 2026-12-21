-- Preserve previously accepted receipts. New commands bind method, path and input.
ALTER TABLE grease_trap_core.case_operations
  ADD COLUMN command_digest text CHECK (command_digest ~ '^[0-9a-f]{64}$'),
  ADD COLUMN command_kind text CHECK (command_kind IN ('create','calculate','revisions','export','delete','close'));
