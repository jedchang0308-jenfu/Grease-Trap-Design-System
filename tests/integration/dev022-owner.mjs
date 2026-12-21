import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath, URL } from "node:url";
import console from "node:console";
const { fetch } = globalThis;
import { once } from "node:events";
import { Pool } from "pg";
import { createServer } from "vite";

export async function verifyGrease({ handle }, sessions) {
  assert.equal(handle.targetClass, "task-owned-local");
  assert.equal(handle.host, "127.0.0.1");
  assert.match(handle.databaseName, /^dev014_[a-f0-9]{20}$/);
  assert.equal(sessions.length, 2);
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const loader = await createServer({
    root,
    configFile: false,
    appType: "custom",
    logLevel: "silent",
    resolve: { alias: { "@": root + "src" } },
    server: { middlewareMode: true, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  const pool = new Pool({
    host: handle.host,
    port: handle.port,
    database: handle.databaseName,
    user: "dev022_grease",
    max: 1,
  });
  let server;
  try {
    const { createApp } = await loader.ssrLoadModule("/server/app.ts");
    const { cookieNames } = await loader.ssrLoadModule("/server/auth/sso.ts");
    const config = { appOrigin: "https://grease-trap.example.test" };
    server = createApp(pool, config, root + "dist-platform");
    server.listen(0, handle.host);
    await once(server, "listening");
    const url = "http://127.0.0.1:" + server.address().port + "/api/cases";
    const request = async (idx, method, path, body, status = 200) => {
      const response = await fetch(url + path, {
        method,
        redirect: "error",
        headers: {
          "content-type": "application/json",
          origin: config.appOrigin,
          cookie: cookieNames(config).session + "=" + sessions[idx].value,
        },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      assert.equal(
        response.status,
        status,
        method +
          " " +
          path +
          " " +
          response.status +
          " " +
          (data?.message ?? ""),
      );
      return data;
    };
    for (const idx of [0, 1]) {
      const created = await request(1 - idx, "POST", "", {
        customer: "測試客戶",
        location: "隔離環境",
        title: "案件" + idx,
        purpose: "回歸",
        taskCode: "T01_DINERS_TO_FLOW",
        mode: "DUAL_COMPARISON",
      });
      const path = "/" + created.case_group_id;
      assert.ok(
        (await request(idx, "GET", "?view=summary-v1")).some(
          (item) => item.case_group_id === created.case_group_id,
        ),
      );
      assert.match(
        JSON.stringify(
          await request(
            idx,
            "GET",
            "?search=" + encodeURIComponent(created.case_no),
          ),
        ),
        new RegExp(created.case_group_id),
      );
      await request(idx, "POST", path + "/calculate", {
        caseId: created.case_group_id,
        revisionNo: created.revision_no,
        taskCode: created.task_code,
        mode: created.mode,
        idempotencyKey: randomUUID(),
        expectedCaseVersion: created.version,
        currentInputs: {
          kind: "DINERS",
          diningType: "CHINESE",
          people: "120",
          greaseCleaningDays: "7",
          sedimentCleaningDays: "7",
        },
        legacyInputs: {
          kind: "DINERS",
          people: "120",
          qLitersPerPersonMeal: "35",
          operationHours: "8",
          safetyFactor: "1.5",
        },
      });
      const saved = await request(idx, "GET", path);
      assert.ok(
        (
          await request(idx, "GET", path + "/reports/preview")
        ).formalHtml.includes(created.case_no),
      );
      await request(idx, "POST", path + "/reports/export", {
        expectedVersion: saved.version,
      });
      const exported = await request(idx, "GET", path);
      assert.equal(exported.report_draft.createdBy, sessions[idx].actor);
      await request(idx, "POST", path + "/revisions", {
        expectedVersion: exported.version,
      });
      const history = await request(idx, "GET", path + "/history");
      assert.equal(history.current.revision_no, 2);
      const historical = await request(idx, "GET", path + "/revisions/1");
      assert.deepEqual(historical.revision, exported);
      assert.equal(historical.current.revision_no, 2);
      assert.equal(
        (await request(idx, "GET", path + "/revisions/1/report")).historical,
        true,
      );
      await request(
        idx,
        "DELETE",
        path,
        { expectedVersion: saved.version },
        409,
      );
      await request(idx, "DELETE", path, {
        expectedVersion: history.current.version,
      });
      await request(idx, "GET", path, undefined, 404);
    }
    console.log(
      "Grease HTTP both roots, other case, historical report, stale and delete PASS",
    );
  } finally {
    if (server?.listening) await new Promise((done) => server.close(done));
    await pool.end();
    await loader.close();
  }
}
