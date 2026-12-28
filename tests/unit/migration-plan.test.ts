import { expect, it } from "vitest";
import { migrationPlan } from "../../server/migration-plan";

it("resumes a legal core or local prefix including pre-persistence local installations", async () => {
  const empty = await migrationPlan([], true);
  const entries = empty.map(({ name, expectedSha256 }) => ({
    name,
    sha256: expectedSha256,
  }));
  for (let i = 0; i <= entries.length; i++) {
    const plan = await migrationPlan(entries.slice(0, i), true);
    expect(
      plan.filter((m) => m.disposition === "PENDING").map((m) => m.name),
    ).toEqual(entries.slice(i).map((m) => m.name));
  }
  const legacy = [...entries.slice(0, 3), ...entries.slice(8)];
  const plan = await migrationPlan(legacy, true);
  expect(
    plan.filter((m) => m.disposition === "PENDING").map((m) => m.name),
  ).toEqual([
    "004_local_persistent_sessions.sql",
    "005_case_operations.sql",
    "006_release_notice.sql",
    "007_case_operation_binding.sql",
    "008_platform_login_generation.sql",
  ]);
  await expect(migrationPlan(legacy)).rejects.toThrow("PREFIX_INVALID");
  for (const bad of [
    [entries[1], entries[0]],
    [entries[0], entries[2]],
    [entries[0], entries[0]],
    [entries[0], { ...entries[1], name: "999_unknown.sql" }],
    [...entries.slice(0, 4), entries[9]],
    [entries[0], entries[4]],
  ]) {
    await expect(migrationPlan(bad, true)).rejects.toThrow("PREFIX_INVALID");
  }
  await expect(
    migrationPlan(
      [...entries.slice(0, 5), { ...entries[5], sha256: "0".repeat(64) }],
      true,
    ),
  ).rejects.toThrow("CHECKSUM_DRIFT");
});
