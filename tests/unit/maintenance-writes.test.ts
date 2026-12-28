import { expect, it } from "vitest";
import {
  holdWrites,
  pendingHold,
  platformRequest,
  readyForWrites,
  validServicePhase,
  resumeWrites,
} from "../../src/infrastructure/data/platform-api";
import { assertNoticeSchema, noticeArgs } from "../../server/notice-job";
import { migrations } from "../../server/migration-plan";

it("allows notice recovery only against a fully inspected current ledger", () => {
  expect(() =>
    assertNoticeSchema({ migrations, pendingMigrations: [] }),
  ).not.toThrow();
  for (const ledger of [migrations.slice(0, -1), [...migrations, "unknown"]]) {
    expect(() =>
      assertNoticeSchema({ migrations: ledger, pendingMigrations: [] }),
    ).toThrow("NOTICE_SCHEMA");
  }
  expect(() =>
    assertNoticeSchema({ migrations, pendingMigrations: migrations.slice(-1) }),
  ).toThrow("NOTICE_SCHEMA");
});

// maintenance-writes
it("keeps a newer maintenance interval closed despite delayed identity and readiness replies", async () => {
  const now = Date.now();
  const ready = {
    version: 1,
    scope: "all",
    state: "ready",
    eventId: "app",
    updatedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 90000).toISOString(),
  };
  holdWrites();
  const old = pendingHold();
  holdWrites();
  resumeWrites(old, ready, now);
  expect(pendingHold()).toBeGreaterThan(old);
  for (const patch of [
    { eventId: "" },
    { scope: "writes" },
    { state: "scheduled" },
    { version: 2 },
    { updatedAt: ready.expiresAt },
  ])
    expect(readyForWrites(200, { ...ready, ...patch }, now)).toBe(false);
  expect(readyForWrites(404, ready, now)).toBe(false);
  for (const offset of [40, 2000, 2001]) {
    expect(readyForWrites(200, ready, now - offset)).toBe(offset <= 2000);
  }
  expect(readyForWrites(200, ready, now + 90000)).toBe(false);
  expect(
    readyForWrites(200, { ...ready, expiresAt: ready.updatedAt }, now - 40),
  ).toBe(false);
  expect(readyForWrites(200, ready, now + 120000)).toBe(false);
  await expect(
    platformRequest("/api/cases", { method: "POST" }),
  ).rejects.toMatchObject({ details: { code: "SERVICE_MAINTENANCE" } });
  expect(readyForWrites(200, ready, now)).toBe(true);
  const partial = { ...ready, state: "degraded", scope: "writes" };
  expect(validServicePhase(200, partial, now, true)).toBe(true);
  expect(validServicePhase(200, partial, now + 90000, true)).toBe(false);
  resumeWrites(pendingHold(), partial, now);
  expect(pendingHold()).toBeGreaterThan(0);
  resumeWrites(pendingHold(), ready, now + 90000);
  expect(pendingHold()).toBeGreaterThan(0);
  resumeWrites(pendingHold(), ready, now);
  expect(pendingHold()).toBe(0);
});

// notice-job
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
