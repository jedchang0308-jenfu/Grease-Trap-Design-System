-- Local-only forward migration. The application's existing ledger tracks it.
ALTER TABLE grease_trap_core.local_people ADD COLUMN administrator_application_id text;
UPDATE grease_trap_core.local_people SET administrator_application_id='grease-trap'
WHERE id='grease-local:admin';
INSERT INTO grease_trap_core.local_people(id,display_name,enabled,case_access,administrator_application_id) VALUES
 ('grease-local:ordinary','無資格測試人員',true,false,null),
 ('grease-local:other-admin','其他系統管理員',true,false,'orgmaster')
ON CONFLICT DO NOTHING;
