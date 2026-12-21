import { expect, it } from "vitest";
import { noticeArgs } from "../../server/notice-job";

const env = {
  GREASE_TRAP_ENVIRONMENT: "prod",
  CLOUD_RUN_JOB: "grease-trap-prod-migrate",
  CLOUD_RUN_EXECUTION: "grease-trap-prod-migrate-9klmc",
  CLOUD_RUN_TASK_INDEX: "0",
  CLOUD_RUN_TASK_COUNT: "1",
  CLOUD_RUN_TASK_ATTEMPT: "0",
};
const release = "a".repeat(40);
const command = [
  release,
  "schedule",
  "0",
  "02487bc3-11e0-4f90-8826-73715f40ff97",
  "all",
  "2027-01-01T00:00:00.000Z",
  "2027-01-01T00:10:00.000Z",
];
it("limits notice changes to a single owner job execution", () => {
  expect(noticeArgs(command, env).change?.revision).toBe(0);
  expect(noticeArgs([release, "read"], env)).toEqual({ releaseId: release });
  expect(
    noticeArgs([release, "cancel", "1", command[3]], env).change?.action,
  ).toBe("cancel");
  expect(
    noticeArgs([release, "extend", "2", ...command.slice(3)], env).change
      ?.action,
  ).toBe("extend");
  for (const patch of [
    { K_SERVICE: "runtime" },
    { CLOUD_RUN_JOB: "other" },
    { CLOUD_RUN_TASK_ATTEMPT: "1" },
    { CLOUD_RUN_TASK_COUNT: "2" },
    { PGHOST: "other" },
    { DATABASE_URL: "other" },
  ])
    expect(() => noticeArgs(command, { ...env, ...patch })).toThrow();
});
it("rejects unbound commands, invalid dates and extra inputs", () => {
  for (const args of [
    [...command, "extra"],
    ["old", ...command.slice(1)],
    [release, "read", "extra"],
    [release, "migrate"],
    [release, "schedule", "-1", ...command.slice(3)],
    command.slice(0, 6),
    [...command.slice(0, 6), command[5]],
  ])
    expect(() => noticeArgs(args, env)).toThrow();
});
