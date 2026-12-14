import { chromium, type Page } from "@playwright/test";
import { appendFile, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import type { SsoConfig } from "../../server/auth/sso";

// Run separately on a fresh SESSION_TEST_DATABASE_URL. Only numeric timings,
// counts and fixture labels leave this process. No URLs, cookies or payloads.
export async function runHealth(pool: Pool, config: SsoConfig, file: string) {
  const n = Number(process.env.GREASE_SAMPLES ?? 20);
  const seconds = Number(process.env.GREASE_SOAK_SECONDS ?? 0);
  const paired = process.env.GREASE_PAIRED === "true";
  const bookmarks = process.env.GREASE_BOOKMARK_PAIRS === "true";
  assert(!bookmarks || seconds === 0);
  assert(
    Number.isInteger(n) && n > 0 && Number.isFinite(seconds) && seconds >= 0,
  );
  const origin = config.appOrigin;
  const portal = config.platformOrigin + "/portal/p";
  const log = (row: object) =>
    appendFile(file, JSON.stringify({ at: new Date(), ...row }) + "\n");
  await writeFile(file, "", { flag: "wx" });
  const db = await pool.query(
    "SELECT current_database() db, current_setting('server_version') pg",
  );
  assert.match(db.rows[0].db, /^grease_session_test_health_/);
  await pool.query("CREATE EXTENSION IF NOT EXISTS pg_stat_statements");
  const stats = async () =>
    (
      await pool.query(`
    SELECT sum(calls)::int calls, round(sum(total_exec_time)::numeric,3)::float8 ms,
      sum(rows)::int rows,sum(shared_blks_hit+shared_blks_read)::int blocks,
      sum(temp_blks_read+temp_blks_written)::int temp,
      sum(calls) filter(where query ~ 'FROM (orgmaster_contract|platform_contract)\\.read_')::int upstream
    FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database())
      AND query NOT LIKE '%pg_stat_statements%'`)
    ).rows[0];
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const create = async (p: Page, i: number) => {
    await p.goto(portal + i);
    await p.locator("a").click();
    await p.locator("#case-search").waitFor();
    return p.evaluate(async (i) => {
      const r = await fetch("/api/cases", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "模擬客戶",
          location: "隔離",
          title: "健康驗收 " + i,
          purpose: "驗收",
          taskCode: "T01_DINERS_TO_FLOW",
          mode: "DUAL_COMPARISON",
        }),
      });
      if (!r.ok) throw new Error("fixture create " + r.status);
      return (await r.json()).case_group_id as string;
    }, i);
  };
  const grow = async (from: number, to: number) =>
    pool.query(
      `INSERT INTO orgmaster_contract.fixture_grants(principal_id,employee_id,assignment_version)
      SELECT 'p'||i,'p'||i,4 FROM generate_series($1::int,$2::int) i`,
      [from, to],
    );
  const errors: string[] = [];
  const journey = async (
    p: Page,
    group: string,
    index: number,
    kind: "switch" | "reopen" | "bookmark",
    id: string,
    who = 0,
  ) => {
    const times: Record<string, number> = {};
    let failed = 0,
      auth = 0,
      lists = 0,
      bytes = 0,
      js = 0,
      status503 = 0,
      start = 0;
    const elapsed = () => Math.round(performance.now() - start);
    const observed = (r: import("@playwright/test").Response) => {
      const path = new URL(r.url()).pathname;
      if (path.endsWith(".js"))
        js += Number(r.headers()["content-length"] ?? 0);
      if (r.status() >= 400) failed++;
      if (r.status() === 503) status503++;
      if (path.endsWith("/authorize")) times.authorize = elapsed();
      if (path.endsWith("/callback")) times.callback = elapsed();
      if (path === "/api/auth/session") {
        auth++;
        times.session = elapsed();
      }
      if (path === "/api/cases") {
        lists++;
        times.listJs = js;
        times.listResponse = elapsed();
        bytes += Number(r.headers()["content-length"] ?? 0);
      }
      if (path === "/api/cases/" + id) times.detailResponse = elapsed();
    };
    let ok = false;
    try {
      if (kind === "switch") await p.goto(portal + who);
      p.on("response", observed);
      start = performance.now();
      if (kind === "switch")
        await p.locator("a").evaluate((a: HTMLElement) => a.click());
      else
        await p.goto(
          origin + "/cases" + (kind === "bookmark" ? "/" + id : ""),
          { waitUntil: "commit", timeout: 10000 },
        );
      if (kind !== "bookmark") {
        await p.waitForFunction(
          (t) =>
            [...document.querySelectorAll(".case-title")].some(
              (a) => a.textContent === t,
            ),
          "健康驗收 " + who,
          { timeout: 10000 },
        );
        times.list = elapsed();
        times.click = elapsed();
        await p.evaluate(
          (t) =>
            [...document.querySelectorAll<HTMLElement>(".case-title")]
              .find((a) => a.textContent === t)!
              .click(),
          "健康驗收 " + who,
        );
      }
      await p.waitForFunction(
        (t) =>
          [...document.querySelectorAll("h1")].some((h) =>
            h.textContent?.includes(t),
          ) && !!document.querySelector("input:not([disabled])"),
        "健康驗收 " + who,
        { timeout: 10000 },
      );
      times.open = elapsed();
      if (kind !== "bookmark") times.tab = times.open - times.click;
      assert.equal(auth, 1);
      assert.equal(lists, kind === "bookmark" ? 0 : 1);
      assert.equal(failed, 0);
      assert.equal(new URL(p.url()).pathname, "/cases/" + id);
      assert(times.detailResponse !== undefined);
      if (kind === "switch")
        assert(times.callback !== undefined && times.authorize !== undefined);
      ok = true;
    } catch (e) {
      errors.push(group + "/" + kind + "/" + index + "/" + (e as Error).name);
    } finally {
      p.off("response", observed);
      await log({
        group,
        index,
        kind,
        who,
        ok,
        auth,
        lists,
        bytes,
        js,
        failed,
        status503,
        ...times,
      });
    }
  };
  try {
    await log({
      n,
      seconds,
      paired,
      bookmarks,
      pg: db.rows[0].pg,
      browser: browser.version(),
      poolMax: pool.options.max,
    });
    await grow(0, 9);
    const ids: string[] = [];
    for (let i = 0; i < 10; i++) ids.push(await create(page, i));
    // Grow archives independently of the current cases and grants.
    const archive = async (from: number, to: number) =>
      pool.query(
        `
      INSERT INTO grease_trap_core.case_revisions(case_group_id,revision_no,record_id,document)
      SELECT case_group_id,i,uid,document||jsonb_build_object('revisionNo',i,'id',uid)
      FROM grease_trap_core.cases CROSS JOIN generate_series($1::int,$2::int) i
      CROSS JOIN LATERAL(SELECT gen_random_uuid() uid WHERE i>0 AND case_group_id IS NOT NULL) u`,
        [from, to],
      );
    // Reserve room for 10 synthetic archives per current case. Only row
    // cardinality is under test here; revision/report correctness has its own
    // transaction fixtures in platform-cases.pg.test.ts.
    await pool.query(`UPDATE grease_trap_core.cases SET revision_no=11,version=11,
       document=document||'{"revisionNo":11,"version":11}'::jsonb`);
    await archive(1, 1);
    const id = ids[0];
    const record = async () =>
      (
        await pool.query(
          "SELECT document FROM grease_trap_core.cases WHERE case_group_id=$1",
          [id],
        )
      ).rows[0].document;
    const before = await record();
    const batch = async (group: string, count: number, offset = 0) => {
      await log({ group, offset, before: await stats() });
      for (let i = offset; i < offset + count; i++) {
        await journey(page, group, i, "switch", id);
        await journey(page, group, i, "reopen", id);
        await journey(page, group, i, "bookmark", id);
      }
      await log({ group, offset, after: await stats() });
    };
    await batch("warmup", 2);
    const direct = async (p: Page) =>
      p.evaluate(async (other) => {
        const list = await (await fetch("/api/cases")).json();
        return {
          listCount: list.length,
          shared: list.filter(
            (r: { created_by: string }) => r.created_by !== "p0",
          ).length,
          otherStatus: (await fetch("/api/cases/" + other)).status,
        };
      }, ids[1]);
    const sqlBefore = await stats();
    const isolation = await direct(page);
    await log({ isolation });
    assert.deepEqual(isolation, { listCount: 10, shared: 9, otherStatus: 200 });
    const sqlAfter = await stats();
    await log({ ordinaryUpstream: sqlAfter.upstream - sqlBefore.upstream });
    assert(sqlBefore.upstream > 0 && sqlAfter.upstream === sqlBefore.upstream);
    if (bookmarks) {
      // Keep the same signed-in browser. Measure only the bookmark, without
      // a preceding SSO, list navigation or user population change.
      for (let i = 0; i < n; i++) {
        const order = i % 2 ? ["history10", "normal"] : ["normal", "history10"];
        for (const group of order) {
          if (group === "history10") await archive(2, 10);
          await log({ group, offset: i, before: await stats() });
          await journey(page, group, i, "bookmark", id);
          await log({ group, offset: i, after: await stats() });
          if (group === "history10")
            await pool.query(
              "DELETE FROM grease_trap_core.case_revisions WHERE revision_no>1",
            );
        }
      }
    } else if (paired && !seconds) {
      // Rotate order to avoid comparing different host-load windows.
      const groups = ["normal", "history10", "users5"];
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < 3; j++) {
          const group = groups[(i + j) % 3];
          if (group === "history10") await archive(2, 10);
          if (group === "users5") await grow(10, 69);
          await batch(group, 1, i);
          if (group === "history10")
            await pool.query(
              "DELETE FROM grease_trap_core.case_revisions WHERE revision_no>1",
            );
          if (group === "users5")
            await pool.query(
              "DELETE FROM orgmaster_contract.fixture_grants WHERE principal_id ~ '^p[1-6][0-9]$'",
            );
        }
      }
    } else await batch("normal", n);
    if (!seconds && !paired && !bookmarks) {
      await archive(2, 10);
      await batch("history10", n);
      await pool.query(
        "DELETE FROM grease_trap_core.case_revisions WHERE revision_no>1",
      );
      // The shared test fixture also contains five non-load principals.
      await grow(10, 69);
      await batch("users5", n);
    }
    if (!seconds && !bookmarks && process.env.GREASE_SERIAL_ONLY !== "true") {
      const pages = await Promise.all(ids.map(() => browser.newPage()));
      await Promise.all(
        pages.map((p, i) => journey(p, "concurrent", i, "switch", ids[i], i)),
      );
      await Promise.all(pages.map((p) => p.close()));
    }
    const until = performance.now() + seconds * 1000;
    let cycle = 0;
    const activeCpu = process.cpuUsage();
    do {
      let idle = 0;
      const count = () => {
        idle++;
      };
      page.on("request", count);
      const cpu = process.cpuUsage();
      await sleep(seconds ? 30000 : 2000);
      page.off("request", count);
      await log({
        cycle,
        idle,
        cpu: process.cpuUsage(cpu),
        cumulativeCpu: process.cpuUsage(activeCpu),
        rss: process.memoryUsage().rss,
        pool: pool.totalCount,
        idleConnections: pool.idleCount,
        waiting: pool.waitingCount,
      });
      if (idle) errors.push("idle/" + cycle);
      if (seconds) {
        if (cycle % 10 === 0) {
          await page.route(
            "**/api/auth/session",
            (r) => r.fulfill({ status: 503, json: {} }),
            { times: 1 },
          );
          await page.goto(origin + "/cases");
          await page
            .getByRole("button", { name: "連線未完成，重新連線" })
            .click();
          await page.locator(".case-title").first().waitFor();
          await page.unroute("**/api/auth/session");
          await log({ cycle, recovery: true });
        }
        await journey(page, "soak", cycle, "reopen", id);
        await journey(page, "soak", cycle, "bookmark", id);
        if (cycle % 5 === 0) await journey(page, "soak", cycle, "switch", id);
      }
      cycle++;
    } while (performance.now() < until);
    assert.deepEqual(await record(), before);
    await log({ unchanged: true, failures: errors.length, first: errors[0] });
    assert.equal(errors.length, 0, errors[0]);
  } finally {
    await browser.close();
  }
}
