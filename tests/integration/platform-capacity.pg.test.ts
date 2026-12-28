import { once } from "node:events";
import { readFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { Client } from "pg";
import { afterEach, expect, it, vi } from "vitest";
import { createApp } from "../../server/app";
import { transaction } from "../../server/auth/session";
import { digest, opaque, sessionCookie } from "../../server/auth/sso";
import { connectDatabase } from "../../server/db";
import { migrations } from "../../server/migration-plan";

const url = process.env.GREASE_CAPACITY_TEST_DATABASE_URL;
afterEach(() => {
  vi.unstubAllEnvs();
});

// Provision a disposable database before opening the application pool. The
// fixture connection must never compete with the two runtime connections.
async function provision(connectionString: string, tokens: string[]) {
  const target = new URL(connectionString);
  if (
    target.protocol !== "postgresql:" ||
    target.hostname !== "127.0.0.1" ||
    !/^\/grease_capacity_test_[a-z0-9_]+$/.test(target.pathname) ||
    target.search ||
    target.hash ||
    process.env.K_SERVICE ||
    process.env.CLOUD_RUN_JOB
  )
    throw new Error(
      "Requires a fresh loopback grease_capacity_test_* database",
    );
  const setup = new Client({ connectionString });
  await setup.connect();
  try {
    const result = await setup.query(
      "SELECT to_regnamespace('grease_trap_core') existing",
    );
    expect(result.rows[0].existing).toBeNull();
    await setup.query(await readFile("db/local/foundation.sql", "utf8"));
    for (const file of migrations)
      await setup.query(await readFile("db/migrations/" + file, "utf8"));
    await setup.query(`
      CREATE SCHEMA platform_contract;
      GRANT USAGE ON SCHEMA platform_contract TO jenfu_grease_trap_runtime;
      CREATE FUNCTION platform_contract.login_active_v1(text,bigint,text)
      RETURNS boolean LANGUAGE SQL STABLE AS $$
        SELECT $1 LIKE 'fixture-%' AND $2 = 1 AND $3 = 'portal'
      $$;
      REVOKE EXECUTE ON FUNCTION platform_contract.login_active_v1(text,bigint,text) FROM PUBLIC;
      GRANT EXECUTE ON FUNCTION platform_contract.login_active_v1(text,bigint,text) TO jenfu_grease_trap_runtime;
    `);
    for (const [index, token] of tokens.entries())
      await setup.query(
        "INSERT INTO grease_trap_core.sessions (token_hash,principal_id,employee_id,assignment_version,principal_auth_epoch,expires_at) VALUES ($1,$2,$2,1,1,now()+interval '10 minutes')",
        [digest(token), "fixture-" + index],
      );
    return (await setup.query("SHOW server_version")).rows[0].server_version;
  } finally {
    await setup.end();
  }
}

it.skipIf(!url)(
  "queues behind two runtime connections and recovers after rollback",
  async () => {
    const peak = process.env.GREASE_CAPACITY_PEAK === "true";
    const tokens = Array.from({ length: peak ? 10 : 2 }, () => opaque());
    const postgres = await provision(url!, tokens);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("GREASE_TRAP_ENVIRONMENT", "local");
    const start = performance.now();
    const cpu = process.cpuUsage();
    const db = await connectDatabase("runtime");
    const { pool } = db;
    const config = {
      appOrigin: "",
      platformOrigin: "https://platform.invalid",
      identityIssuer: "https://id.invalid",
      cookieKey: opaque(),
    };
    const app = createApp(pool, config, "dist-platform");
    const metrics = {
      postgres,
      httpPort: 0,
      coldMs: 0,
      clients: 0,
      acquired: 0,
      released: 0,
      peak: 0,
      backends: 0,
      waiting: 0,
      failures: 0,
      http503: 0,
      timeouts: 0,
      deadlocks: 0,
      idle: 0,
      afterClose: -1,
    };
    pool.on("connect", () => {
      metrics.clients++;
    });
    pool.on("acquire", () => {
      metrics.acquired++;
      metrics.peak = Math.max(metrics.peak, pool.totalCount);
    });
    pool.on("release", () => {
      metrics.released++;
      metrics.waiting = Math.max(metrics.waiting, pool.waitingCount);
    });
    const durations: number[] = [];
    async function request(path: string, who: number, body?: object) {
      try {
        const r = await fetch(config.appOrigin + path, {
          method: body ? "POST" : "GET",
          headers: {
            cookie: sessionCookie + "=" + tokens[who],
            origin: config.appOrigin,
            "content-type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10000),
          redirect: "error",
        });
        if (r.status === 503) metrics.http503++;
        if (!r.ok) throw new Error("HTTP " + r.status);
        return await r.json();
      } catch (error) {
        metrics.failures++;
        if (error instanceof Error && error.name === "TimeoutError")
          metrics.timeouts++;
        throw error;
      }
    }
    try {
      app.listen(0, "127.0.0.1");
      await once(app, "listening");
      metrics.httpPort = (app.address() as AddressInfo).port;
      config.appOrigin = "http://127.0.0.1:" + metrics.httpPort;
      expect(pool.totalCount).toBe(0);
      const session = await request("/api/auth/session", 0);
      metrics.coldMs = performance.now() - start;
      expect(session.actor.id).toBe("fixture-0");
      const saved = await request("/api/cases", 0, {
        customer: "測試",
        location: "隔離",
        title: "共用案件",
        purpose: "容量",
        taskCode: "T01_DINERS_TO_FLOW",
        mode: "DUAL_COMPARISON",
      });
      const id = saved.case_group_id;
      expect(id).toBeTruthy();

      // Count live PostgreSQL backends through an already borrowed connection.
      const one = await pool.connect();
      try {
        const two = await pool.connect();
        let queued;
        try {
          // The runtime role cannot inspect other users' backend_type.
          const stats = await one.query(
            "SELECT numbackends FROM pg_stat_database WHERE datname=current_database()",
          );
          metrics.backends = stats.rows[0].numbackends;
          expect(metrics.backends).toBe(2);
          expect(pool.idleCount).toBe(0);
          queued = pool.query("SELECT 1 AS ok");
          expect(pool.waitingCount).toBe(1);
        } finally {
          two.release();
        }
        expect((await queued).rows[0].ok).toBe(1);
      } finally {
        one.release();
      }

      await expect(
        transaction(pool, async (client) => {
          await client.query(
            "DELETE FROM grease_trap_core.sessions WHERE principal_id='fixture-1'",
          );
          await client.query("SELECT 1/0");
        }),
      ).rejects.toMatchObject({ code: "22012" });
      expect((await request("/api/auth/session", 1)).actor.id).toBe(
        "fixture-1",
      );

      for (let i = 0; i < (peak ? 20 : 5); i++) {
        const batch = await Promise.allSettled(
          Array.from({ length: peak ? 20 : 3 }, async (_, j) => {
            const who = peak ? j % tokens.length : 1;
            const before = performance.now();
            const list = await request("/api/cases?view=summary-v1", who);
            expect(list[0].case_group_id).toBe(id);
            const item = await request("/api/cases/" + id, who);
            expect(item.case_group_id).toBe(id);
            durations.push(performance.now() - before);
          }),
        );
        for (const r of batch) if (r.status === "rejected") throw r.reason;
      }
      const stats = await pool.query(
        "SELECT deadlocks::int FROM pg_stat_database WHERE datname=current_database()",
      );
      metrics.deadlocks = stats.rows[0].deadlocks;
      metrics.idle = pool.idleCount;
      expect(metrics.deadlocks).toBe(0);
      expect(metrics.peak).toBe(2);
      expect(metrics.clients).toBe(2);
      expect(metrics.waiting).toBeGreaterThan(0);
      expect(pool.waitingCount).toBe(0);
      expect(metrics.idle).toBe(2);
      expect(metrics.acquired).toBe(metrics.released);
    } finally {
      if (app.listening)
        await new Promise<void>((resolve) => app.close(() => resolve()));
      await db.close();
      metrics.afterClose = pool.totalCount;
      const usage = process.cpuUsage(cpu);
      const ordered = [...durations].sort((a, b) => a - b);
      const percentile = (p: number) =>
        ordered[Math.ceil(p * ordered.length) - 1];
      console.log(
        JSON.stringify({
          ...metrics,
          nodeCpuMs: (usage.user + usage.system) / 1000,
          elapsedMs: performance.now() - start,
          peakMode: peak,
          identities: tokens.length,
          journeys: durations.length,
          p95Ms: percentile(0.95),
          p99Ms: percentile(0.99),
          durations,
        }),
      );
    }
    expect(metrics.afterClose).toBe(0);
  },
  60000,
);
