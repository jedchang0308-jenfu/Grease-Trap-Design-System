import { expect, it } from "vitest";
import {
  holdWrites,
  pendingHold,
  platformRequest,
  readyForWrites,
  validServicePhase,
  resumeWrites,
} from "../../src/infrastructure/data/platform-api";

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
