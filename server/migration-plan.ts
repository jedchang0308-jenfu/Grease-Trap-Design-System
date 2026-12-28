import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

export const migrations = [
  "001_cases.sql",
  "002_platform_sessions.sql",
  "003_session_scope_audit.sql",
  "004_local_persistent_sessions.sql",
  "005_case_operations.sql",
  "006_release_notice.sql",
  "007_case_operation_binding.sql",
  "008_platform_login_generation.sql",
] as const;
const localFiles = [
  "local/002_app_administrator.sql",
  "local/003_legacy_case_number_compatibility.sql",
];

type Entry = { name: string; sha256: string };

// Local-only SQL has its own prefix. A future core migration can follow
// already-installed local files without pretending it was applied earlier.
export async function migrationPlan(ledger: Entry[], local = false) {
  const core = ledger.filter((row) => !row.name.startsWith("local/"));
  const extras = ledger.filter((row) => row.name.startsWith("local/"));
  if (
    core.some((row, i) => row.name !== migrations[i]) ||
    extras.some((row, i) => !local || row.name !== localFiles[i]) ||
    (extras.length &&
      ledger.findIndex((row) => row.name.startsWith("local/")) < 3)
  )
    throw new Error("GREASE_INSPECT_LEDGER_PREFIX_INVALID");
  return Promise.all(
    [...migrations, ...(local ? localFiles : [])].map(async (name) => {
      const sql = await readFile(
        (name.startsWith("local/") ? "db/" : "db/migrations/") + name,
        "utf8",
      );
      const expectedSha256 = createHash("sha256")
        .update(sql.replaceAll("\r\n", "\n"))
        .digest("hex");
      const applied = ledger.find((row) => row.name === name);
      if (applied && applied.sha256 !== expectedSha256)
        throw new Error("GREASE_INSPECT_MIGRATION_CHECKSUM_DRIFT");
      return {
        name,
        sql,
        expectedSha256,
        disposition: applied ? "APPLIED_MATCH" : "PENDING",
      };
    }),
  );
}
