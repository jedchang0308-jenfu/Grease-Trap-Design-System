import assert from "node:assert/strict";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { Pool } from "pg";

const root = resolve(
  process.env.GREASE_VERIFICATION_ROOT ??
    "output/local-data/dev021-combination",
);
const windowFile = process.env.GREASE_WINDOW_FILE;
const app = "http://127.0.0.1:12070";
const standalone = "http://127.0.0.1:12071";
const portal = "http://localhost:12000";
const traceFile = resolve(root, "query-trace.jsonl");
const newCaseMode = process.env.GREASE_OBSERVER_NEW_CASE === "true";
let fixture = newCaseMode
  ? { normalPaths: {} }
  : JSON.parse(
      await readFile(
        resolve(
          root,
          process.env.GREASE_CASE_FIXTURE_FILE ?? "central-standalone.json",
        ),
        "utf8",
      ),
    );
let casePath = fixture.caseGroupId ? "/api/cases/" + fixture.caseGroupId : null;
let creationAttempted = false;
const cookieJars = new Map();
let target;
let lastRow;
const oldLogins = new Map();
const oldLoginSourceSessions = new Set();
let approvedWindow;
let databaseCoverageBefore;
const checks = [];
const runId = Date.now() + "-" + process.pid;
const reportFile = resolve(root, "observer-results-" + runId + ".json");
const files = [
  "server/app.ts",
  "server/auth/session.ts",
  "server/auth/sso.ts",
  "server/cases/http.ts",
  "server/cases/postgres-case-store.ts",
  "server/db.ts",
  "server/local-host.ts",
  "src/application/cases/service-context.ts",
  "scripts/local-host.mjs",
  "scripts/dev021-query-trace.mjs",
  "scripts/dev021-grease-observer.mjs",
];
const sources = async () =>
  Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [
        file,
        createHash("sha256")
          .update(await readFile(resolve(file)))
          .digest("hex"),
      ]),
    ),
  );
const sourceStart = await sources();
const head = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
  windowsHide: true,
}).trim();

async function databaseCoverage() {
  execFileSync(process.execPath, ["scripts/dev021-grease-coverage.mjs"], {
    cwd: process.cwd(),
    encoding: "utf8",
    windowsHide: true,
    timeout: 30000,
    maxBuffer: 1024 * 1024,
    env: { ...process.env, NODE_OPTIONS: "", GREASE_VERIFICATION_ROOT: root },
  });
  const report = JSON.parse(
    await readFile(resolve(root, "source-coverage.json"), "utf8"),
  );
  assert.equal(
    report.boundedOwnDatabaseHelpers,
    true,
    "Database helper coverage changed",
  );
  return {
    sources: report.sources,
    functions: report.functions,
    triggers: report.triggers,
    relations: report.relations,
  };
}
function jarFor(jars, url) {
  const host = new URL(url).hostname;
  if (!jars.has(host)) jars.set(host, new Map());
  return jars.get(host);
}
async function request(
  url,
  { method = "GET", body, form, cookie, jars = cookieJars } = {},
) {
  const destination = new URL(url);
  assert(
    [app, standalone, portal].includes(destination.origin),
    "Unexpected verification destination",
  );
  const jar = jarFor(jars, url);
  const headers = {
    origin: destination.origin,
    cookie: cookie ?? [...jar].map(([k, v]) => k + "=" + v).join("; "),
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (form) headers["content-type"] = "application/x-www-form-urlencoded";
  const response = await fetch(url, {
    method,
    headers,
    redirect: "manual",
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    ...(form ? { body: new URLSearchParams(form) } : {}),
    signal: AbortSignal.timeout(30000),
  });
  for (const line of response.headers.getSetCookie()) {
    const pair = line.split(";")[0],
      at = pair.indexOf("=");
    if (/Max-Age=0(?:;|$)/i.test(line)) jar.delete(pair.slice(0, at));
    else jar.set(pair.slice(0, at), pair.slice(at + 1));
  }
  return response;
}
async function json(url, options, expected = 200) {
  const response = await request(url, options);
  let value;
  try {
    value = await response.json();
  } catch {
    assert.fail(
      "Native API returned a non-JSON body, status " + response.status,
    );
  }
  assert.equal(
    response.status,
    expected,
    "Native API returned " + response.status,
  );
  return value;
}
async function traceRows() {
  const text = await readFile(traceFile, "utf8").catch((error) => {
    if (error.code !== "ENOENT") throw error;
    return "";
  });
  return text.trim()
    ? text
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line))
        .filter((row) => row.origin === app)
    : [];
}
async function counts() {
  const rows = await traceRows();
  const events = approvedWindow?.workerPids
    ? rows.filter((row) => approvedWindow.workerPids.includes(row.pid))
    : rows;
  return {
    ready: events.filter((x) => x.kind === "instrumentation-ready").length,
    effective: events.filter((x) => x.kind === "effective-authority").length,
    upstreamSql: events.filter(
      (x) => x.kind === "upstream-sql" || x.kind === "effective-authority",
    ).length,
    upstreamHttp: events.filter((x) => x.kind === "upstream-http").length,
    localSql: events.filter((x) => x.kind === "local-sql").length,
    httpSuccess: events.filter(
      (x) =>
        x.kind === "upstream-http-response" &&
        x.status >= 200 &&
        x.status < 300,
    ).length,
    httpClientError: events.filter(
      (x) =>
        x.kind === "upstream-http-response" &&
        x.status >= 400 &&
        x.status < 500,
    ).length,
    httpServerError: events.filter(
      (x) => x.kind === "upstream-http-response" && x.status >= 500,
    ).length,
    httpFailure: events.filter((x) => x.kind === "http-failure").length,
  };
}
async function authority(principalId, employeeId) {
  const env = JSON.parse(
    await readFile(resolve(root, "integrated-env.json"), "utf8"),
  );
  const url = new URL(env.DATABASE_URL);
  const binding = JSON.parse(
    await readFile(resolve(root, "data-binding.json"), "utf8"),
  );
  const manifest = JSON.parse(
    await readFile(resolve(root, "manifest.json"), "utf8"),
  );
  assert.equal(binding.mode, "external");
  assert(["127.0.0.1", "localhost"].includes(binding.host));
  assert.equal(url.hostname, binding.host);
  assert.equal(url.port, String(binding.port));
  assert.equal(url.pathname, "/" + manifest.target.database);
  const pool = new Pool({
    connectionString: env.DATABASE_URL,
    options: "-c role=jenfu_grease_trap_runtime",
    max: 1,
    connectionTimeoutMillis: 5000,
  });
  try {
    return (
      await pool.query(
        "SELECT principal_id,employee_id,assignment_version,valid_until,application_admin,definition_version,definition_sha256,profile_id FROM orgmaster_contract.read_grease_trap_grant_v2($1,$2)",
        [principalId, employeeId],
      )
    ).rows;
  } finally {
    await pool.end();
  }
}
async function workerCoverage(pids = []) {
  const expected = createHash("sha256")
    .update(await readFile(resolve("scripts/dev021-query-trace.mjs")))
    .digest("hex");
  const rows = (await traceRows()).filter(
    (row) => row.kind === "instrumentation-ready",
  );
  const workers = pids.map((pid) => ({
    pid,
    ready: rows.some(
      (row) =>
        row.pid === pid &&
        row.instrumentationSha256 === expected &&
        row.productSources &&
        Object.keys(row.productSources).length === 4 &&
        Object.entries(row.productSources).every(
          ([file, sha]) => sourceStart[file] === sha,
        ),
    ),
  }));
  return {
    preloadSha256: expected,
    workers,
    observedReady: rows.map(({ pid, instrumentationSha256 }) => ({
      pid,
      instrumentationSha256,
    })),
  };
}
function difference(after, before) {
  return Object.fromEntries(
    Object.keys(after).map((key) => [key, after[key] - before[key]]),
  );
}
async function windowReady() {
  const window =
    approvedWindow ??
    (windowFile ? JSON.parse(await readFile(windowFile, "utf8")) : null);
  assert(
    window,
    "The coordinator must arm the grease window before identity or business operations",
  );
  assert.equal(window.applicationId, "grease-trap");
  assert.equal(
    window.status,
    "ready",
    "The central coordinator has not opened the grease window",
  );
  assert(
    window.windowId && window.targetIdentityId && window.targetPrincipalId,
  );
  assert(
    window.targetEmployeeId &&
      Array.isArray(window.workerPids) &&
      window.workerPids.length > 0,
  );
  return window;
}
async function authorize(jars, returnTo) {
  const start = await request(
    app + "/api/auth/jenfu-sso/start?returnTo=" + encodeURIComponent(returnTo),
    { jars },
  );
  assert.equal(start.status, 303);
  const url = new URL(start.headers.get("location"));
  assert.equal(url.origin, portal);
  assert.equal(
    url.searchParams.get("redirect_uri"),
    app + "/api/auth/jenfu-sso/callback",
  );
  const response = await request(url.href, { jars });
  assert.equal(
    response.status,
    303,
    "Central authorization rejected the actual published appointment",
  );
  const callback = new URL(response.headers.get("location"));
  assert.equal(callback.origin, app);
  assert(
    callback.searchParams.has("code"),
    "Central authorization returned an error",
  );
  return callback.href;
}
function calculation(row, people) {
  return {
    caseId: fixture.caseGroupId,
    revisionNo: row.revision_no,
    taskCode: row.task_code,
    mode: row.mode,
    idempotencyKey: randomUUID(),
    expectedCaseVersion: row.version,
    currentInputs: {
      kind: "DINERS",
      diningType: "CHINESE",
      people: String(people),
      greaseCleaningDays: "7",
      sedimentCleaningDays: "7",
    },
    legacyInputs: {
      kind: "DINERS",
      people: String(people),
      qLitersPerPersonMeal: "35",
      operationHours: "8",
      safetyFactor: "1.5",
    },
  };
}
async function readCase(origin = app) {
  assert(casePath, "Create this run's case before reading or changing it");
  const row = await json(origin + casePath);
  if (origin === app) lastRow = row;
  return {
    caseGroupId: row.case_group_id,
    caseNo: row.case_no,
    revision: row.revision_no,
    version: row.version,
    people: row.input_payload.currentInputs?.people,
    preparedBy: row.prepared_by,
    reportCreatedBy: row.report_draft?.createdBy,
  };
}
async function business(action) {
  assert(
    (await workerCoverage(approvedWindow.workerPids)).workers.every(
      (worker) => worker.ready,
    ),
    "Worker instrumentation changed",
  );
  const before = await counts();
  assert(
    before.ready > 0,
    "The real application process has no loaded query instrumentation",
  );
  const result = await action();
  const delta = difference(await counts(), before);
  assert.equal(
    delta.upstreamSql,
    0,
    "Ordinary operations performed upstream authorization SQL",
  );
  assert.equal(
    delta.upstreamHttp,
    0,
    "Ordinary operations performed upstream HTTP",
  );
  assert(delta.localSql > 0, "No real server SQL was observed");
  return { result, counts: delta };
}
const handlers = {
  async arm(message) {
    assert.equal(message.applicationId, "grease-trap");
    assert.equal(message.ready, true);
    assert(
      message.windowId &&
        message.targetIdentityId &&
        message.targetPrincipalId &&
        message.targetEmployeeId,
    );
    assert(
      Array.isArray(message.workerPids) && message.workerPids.length > 0,
      "Coordinator must name every actual App server worker",
    );
    const coverage = await workerCoverage(message.workerPids);
    assert(
      coverage.workers.every((worker) => worker.ready),
      "An actual App worker has not loaded the current preload",
    );
    const grants = await authority(
      message.targetPrincipalId,
      message.targetEmployeeId,
    );
    databaseCoverageBefore = await databaseCoverage();
    assert.equal(
      grants.length,
      1,
      "The named Principal has no unique real OrgMaster grant",
    );
    if (message.requireAdmin) {
      assert.equal(grants[0].application_admin, true);
      assert.equal(
        grants[0].definition_version,
        "grease-trap.administration.2026-12-03.v1",
      );
      assert.equal(
        grants[0].definition_sha256,
        "e3794ad997e3aef8497f9ae77c3f1d48d389dc4bd25ec54e8f054e44b736d785",
      );
      assert.equal(
        grants[0].profile_id,
        "grease-trap-full-application-administration",
      );
    }
    approvedWindow = {
      applicationId: message.applicationId,
      status: "ready",
      windowId: message.windowId,
      targetIdentityId: message.targetIdentityId,
      targetPrincipalId: message.targetPrincipalId,
      targetEmployeeId: message.targetEmployeeId,
      workerPids: message.workerPids,
    };
    return {
      windowId: message.windowId,
      targetPrincipalId: message.targetPrincipalId,
      coverage,
      authority: grants[0],
      databaseCoverage: databaseCoverageBefore,
    };
  },
  async ready(message) {
    return {
      head,
      sourceHashes: sourceStart,
      counts: await counts(),
      caseNo: fixture.caseNo,
      casePath,
      coordinatorArmRequired: true,
      workerCoverage: await workerCoverage(message.workerPids),
    };
  },
  async login(message) {
    const window = await windowReady();
    assert(
      (await workerCoverage(window.workerPids)).workers.every(
        (worker) => worker.ready,
      ),
      "Worker instrumentation drifted",
    );
    target = {
      identityId: window.targetIdentityId,
      principalId: window.targetPrincipalId,
    };
    await json(portal + "/api/auth/local-test/session", {
      method: "POST",
      body: { identityId: target.identityId },
    });
    const me = await json(portal + "/api/auth/me");
    assert.equal(me.user.principalId, target.principalId);
    const before = await counts();
    assert(
      before.ready > 0,
      "Application instrumentation must be loaded before the login window",
    );
    const returnTo = fixture.normalPaths.historicalReport ?? "/cases";
    let callback;
    if (message.entry === "catalog") {
      const launch = await request(portal + "/api/apps/grease-trap/launch");
      assert([303, 307].includes(launch.status));
      const location = new URL(launch.headers.get("location"));
      assert.equal(location.origin, app);
      const start = await request(location.href);
      assert.equal(start.status, 303);
      const auth = await request(start.headers.get("location"));
      assert.equal(auth.status, 303);
      callback = auth.headers.get("location");
    } else callback = await authorize(cookieJars, returnTo);
    const accepted = await request(callback);
    assert.equal(accepted.status, 303);
    if (message.entry !== "catalog")
      assert.equal(accepted.headers.get("location"), returnTo);
    const after = await counts(),
      delta = difference(after, before);
    assert.equal(
      delta.effective,
      1,
      "A successful App session must resolve authority exactly once",
    );
    assert.equal(
      delta.upstreamSql,
      2,
      "Login must read the Principal auth state and effective grant once each",
    );
    assert.equal(
      delta.upstreamHttp,
      1,
      "SSO code must be exchanged exactly once",
    );
    assert.equal(
      delta.httpSuccess,
      1,
      "The single SSO token exchange must succeed",
    );
    const actor = await json(app + "/api/auth/session");
    assert.equal(actor.actor.id, target.principalId);
    return {
      principalId: actor.actor.id,
      source: actor.actor.source,
      evidenceClass: "central-test-http",
      entry: message.entry ?? "bookmark",
      counts: delta,
    };
  },
  async create() {
    await windowReady();
    assert(
      newCaseMode,
      "Creation requires explicit GREASE_OBSERVER_NEW_CASE=true",
    );
    assert(
      !creationAttempted && !casePath,
      "Do not retry a create with an unknown outcome; read back its recorded title first",
    );
    assert(target?.principalId, "Login before creating this run's case");
    creationAttempted = true;
    const title = "DEV021 central-test HTTP " + runId;
    const journal = resolve(root, "observer-created-case-" + runId + ".json");
    await writeFile(
      journal,
      JSON.stringify(
        {
          runId,
          title,
          phase: "CREATE_INTENT",
          evidenceClass: "central-test-http",
        },
        null,
        2,
      ) + "\n",
      { mode: 0o600 },
    );
    return business(async () => {
      const actor = await json(app + "/api/auth/session");
      assert.equal(actor.actor.id, target.principalId);
      const row = await json(app + "/api/cases", {
        method: "POST",
        body: {
          title,
          customer: "DEV021 isolated test",
          location: "disposable local database",
          purpose: "Central-test HTTP acceptance",
          taskCode: "T02_DINERS_TO_DESIGN",
          mode: "CURRENT_QG",
        },
      });
      assert.match(row.case_group_id, /^[a-f0-9-]{36}$/);
      assert.equal(row.created_by, target.principalId);
      fixture = {
        caseGroupId: row.case_group_id,
        caseNo: row.case_no,
        normalPaths: {
          case: "/cases/" + row.case_group_id,
          report: "/cases/" + row.case_group_id + "/report",
          history: "/cases/" + row.case_group_id + "/history",
          historicalReport: "/cases/" + row.case_group_id + "/history/1/report",
        },
      };
      casePath = "/api/cases/" + fixture.caseGroupId;
      await writeFile(
        journal,
        JSON.stringify(
          {
            runId,
            title,
            phase: "CREATED",
            evidenceClass: "central-test-http",
            ...fixture,
          },
          null,
          2,
        ) + "\n",
        { mode: 0o600 },
      );
      return readCase();
    });
  },
  async revision() {
    await windowReady();
    assert(
      newCaseMode && creationAttempted && casePath,
      "Archive only this run's newly created case",
    );
    return business(async () => {
      await readCase();
      const prior = lastRow;
      assert(prior.report_draft, "Save a report before archiving its revision");
      await json(app + casePath + "/revisions", {
        method: "POST",
        body: { expectedVersion: prior.version },
      });
      const current = await readCase();
      assert.equal(current.revision, prior.revision_no + 1);
      const archivedResponse = await json(
        app + casePath + "/revisions/" + prior.revision_no,
      );
      const archived = archivedResponse.revision;
      assert.equal(archived.version, prior.version);
      assert.equal(
        archived.report_draft.snapshotHash,
        prior.report_draft.snapshotHash,
      );
      const report = await json(
        app + casePath + "/revisions/" + prior.revision_no + "/report",
      );
      assert(report.formalHtml.includes(fixture.caseNo));
      return {
        current,
        archivedRevision: prior.revision_no,
        archivedVersion: prior.version,
        snapshotHash: prior.report_draft.snapshotHash,
      };
    });
  },
  async authority(message) {
    const window = await windowReady();
    return {
      grants: await authority(
        message.principalId ?? window.targetPrincipalId,
        message.employeeId ?? window.targetEmployeeId,
      ),
    };
  },
  async read() {
    return business(async () => {
      const actor = await json(app + "/api/auth/session");
      assert.equal(actor.actor.id, target.principalId);
      const row = await readCase();
      await json(app + casePath + "/history");
      await json(app + casePath + "/revisions/1");
      const report = await json(app + casePath + "/revisions/1/report");
      assert(report.formalHtml.includes(fixture.caseNo));
      await json(app + casePath + "/reports/preview");
      return row;
    });
  },
  async save(message) {
    await windowReady();
    return business(async () => {
      await readCase();
      await json(app + casePath + "/calculate", {
        method: "POST",
        body: calculation(lastRow, message.people ?? 241),
      });
      await readCase();
      await json(app + casePath + "/reports/export", {
        method: "POST",
        body: { expectedVersion: lastRow.version },
      });
      const row = await readCase();
      assert.equal(row.preparedBy, target.principalId);
      return row;
    });
  },
  async browser() {
    return business(async () => {
      await readCase();
      const { chromium } = await import("@playwright/test");
      const browser = await chromium.launch({ headless: true });
      try {
        const context = await browser.newContext();
        const cookies = [...jarFor(cookieJars, app)].map(([name, value]) => ({
          name,
          value,
          url: app,
          httpOnly: true,
          secure: true,
          sameSite: "Lax",
        }));
        await context.addCookies(cookies);
        const page = await context.newPage();
        const errors = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.goto(app + fixture.normalPaths.case);
        await page
          .getByRole("heading", { name: lastRow.title, exact: true })
          .waitFor();
        await page.goto(app + fixture.normalPaths.report);
        await page
          .locator('iframe[title="客戶設計計算報告草稿預覽"]')
          .waitFor();
        await page.reload();
        await page
          .locator('iframe[title="客戶設計計算報告草稿預覽"]')
          .waitFor();
        await page.goto(app + fixture.normalPaths.historicalReport);
        await page.reload();
        await page.locator('iframe[title="歷史版本報告預覽"]').waitFor();
        assert.deepEqual(errors, []);
        return {
          casePage: true,
          currentReportReload: true,
          historicalReportReload: true,
          pageErrors: errors.length,
        };
      } finally {
        await browser.close();
      }
    });
  },
  async standalone(message) {
    await windowReady();
    const person = message.person ?? "grease-local:admin";
    const login = await request(standalone + "/api/auth/local/login", {
      method: "POST",
      form: { person },
    });
    assert.equal(login.status, 303);
    const actor = await json(standalone + "/api/auth/session");
    assert.equal(actor.actor.id, person);
    return {
      principalId: actor.actor.id,
      caseAccess: actor.actor.caseAccess,
      row: actor.actor.caseAccess ? await readCase(standalone) : null,
    };
  },
  async standaloneSave(message) {
    await windowReady();
    const row = await json(standalone + casePath);
    await json(standalone + casePath + "/calculate", {
      method: "POST",
      body: calculation(row, message.people ?? 251),
    });
    const saved = await json(standalone + casePath);
    await json(standalone + casePath + "/reports/export", {
      method: "POST",
      body: { expectedVersion: saved.version },
    });
    return readCase(standalone);
  },
  async standaloneLogout() {
    assert.equal(
      (await request(standalone + "/api/auth/logout", { method: "POST" }))
        .status,
      303,
    );
    assert.equal((await request(standalone + "/api/auth/session")).status, 401);
    const actor = await json(app + "/api/auth/session");
    assert.equal(actor.actor.id, target.principalId);
    return {
      standaloneSessionStatus: 401,
      integratedPrincipalId: actor.actor.id,
    };
  },
  async stageOldLogin(message) {
    await windowReady();
    const slot = message.slot ?? "default";
    assert.match(slot, /^[a-z0-9-]{1,32}$/);
    assert(!oldLogins.has(slot), "Do not replace an untested old proof");
    await readCase();
    const jars = new Map(
      [...cookieJars].map(([host, jar]) => [host, new Map(jar)]),
    );
    // The Portal permits one outstanding code per source session/client.
    // Issue each proof from a normal, separate synthetic Portal session so
    // staging the second proof cannot invalidate the first before revocation.
    jars.delete(new URL(portal).hostname);
    await json(portal + "/api/auth/local-test/session", {
      method: "POST",
      body: { identityId: target.identityId },
      jars,
    });
    const source = await json(portal + "/api/auth/me", { jars });
    assert.equal(source.user.principalId, target.principalId);
    const sourceKey = createHash("sha256")
      .update(JSON.stringify([...jarFor(jars, portal)]))
      .digest("hex");
    assert(jarFor(jars, portal).size > 0);
    assert.notEqual(
      sourceKey,
      createHash("sha256")
        .update(JSON.stringify([...jarFor(cookieJars, portal)]))
        .digest("hex"),
    );
    assert(
      !oldLoginSourceSessions.has(sourceKey),
      "Old proofs require separate source sessions",
    );
    oldLoginSourceSessions.add(sourceKey);
    const callback = await authorize(
      jars,
      fixture.normalPaths.historicalReport,
    );
    const codeDigest = createHash("sha256")
      .update(new URL(callback).searchParams.get("code"))
      .digest("hex");
    oldLogins.set(slot, {
      jars,
      callback,
      at: Date.now(),
    });
    return {
      staged: true,
      slot,
      independentSyntheticPortalSession: true,
      codeDigest,
      caseVersion: lastRow.version,
      expiresInSeconds: 60,
    };
  },
  async rejected(message) {
    assert(
      lastRow,
      "A valid pre-revocation case/CAS must already be held in memory",
    );
    const before = await counts();
    const session = await request(app + "/api/auth/session");
    const read = await request(app + casePath);
    const write = await request(app + casePath + "/calculate", {
      method: "POST",
      body: calculation(lastRow, message.people ?? 999),
    });
    assert.equal(session.status, 401);
    assert.equal(read.status, 401);
    assert.equal(write.status, 401);
    return {
      sessionStatus: session.status,
      readStatus: read.status,
      writeStatus: write.status,
      heldCaseVersion: lastRow.version,
      counts: difference(await counts(), before),
    };
  },
  async oldLoginRejected(message) {
    const slot = message.slot ?? "default";
    const oldLogin = oldLogins.get(slot);
    assert(oldLogin, "Stage the old login immediately before prepare");
    assert(
      Date.now() - oldLogin.at < 50000,
      "Old proof expired, its rejection cannot prove revocation",
    );
    const before = await counts();
    const response = await request(oldLogin.callback, { jars: oldLogin.jars });
    const delta = difference(await counts(), before);
    assert(
      Date.now() - oldLogin.at < 55000,
      "Proof validity expired during the probe",
    );
    assert.equal(
      delta.upstreamHttp,
      1,
      "The original callback transaction must reach the real token exchange",
    );
    assert.equal(
      delta.httpSuccess + delta.httpClientError,
      1,
      "An actual exchange response is required",
    );
    assert.equal(
      delta.httpServerError,
      0,
      "Provider unavailability is not revocation evidence",
    );
    assert.equal(
      delta.httpFailure,
      0,
      "Network failure is not revocation evidence",
    );
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), "/login");
    assert.equal(
      (await request(app + "/api/auth/session", { jars: oldLogin.jars }))
        .status,
      401,
    );
    oldLogins.delete(slot);
    return {
      slot,
      rejectedBeforeExpiry: true,
      nativeSessionStatus: 401,
      counts: delta,
    };
  },
  async negative(message) {
    await windowReady();
    assert(
      message.principalId && message.employeeId,
      "Coordinator must name the negative Principal and Employee",
    );
    assert.equal(
      (await authority(message.principalId, message.employeeId)).length,
      0,
      "Negative identity still has a real App grant",
    );
    const jars = new Map();
    await json(portal + "/api/auth/local-test/session", {
      method: "POST",
      body: { identityId: message.identityId },
      jars,
    });
    const me = await json(portal + "/api/auth/me", { jars });
    assert(
      message.principalId,
      "The coordinator must name the negative Principal",
    );
    assert.equal(me.user.principalId, message.principalId);
    const launch = await request(portal + "/api/apps/grease-trap/launch", {
      jars,
    });
    assert(
      [401, 403, 404].includes(launch.status),
      "Unqualified identity received a Portal launch",
    );
    assert.equal((await request(app + casePath, { jars })).status, 401);
    return {
      identityId: message.identityId,
      principalId: me.user.principalId,
      catalogStatus: launch.status,
      caseStatus: 401,
    };
  },
  async logout() {
    assert.equal(
      (await request(app + "/api/auth/logout", { method: "POST" })).status,
      303,
    );
    assert.equal((await request(app + "/api/auth/session")).status, 401);
    return { nativeSessionStatus: 401 };
  },
  async finish() {
    assert.equal(oldLogins.size, 0, "A staged old proof has not been tested");
    const end = await sources();
    assert.deepEqual(
      end,
      sourceStart,
      "Affected executable source changed during verification",
    );
    if (databaseCoverageBefore)
      assert.deepEqual(
        await databaseCoverage(),
        databaseCoverageBefore,
        "Database helper/source coverage drifted during the window",
      );
    assert(
      checks.every((check) => check.ok),
      "An earlier verification check failed; consult this preserved run before claiming completion",
    );
    return {
      head,
      sourceHashes: end,
      checks: checks.length,
      approvedWindow: Boolean(approvedWindow),
      databaseCoverage: databaseCoverageBefore,
    };
  },
};
async function dispatch(message) {
  const result = {
    id: message.id,
    action: message.action,
    at: new Date().toISOString(),
  };
  try {
    assert(handlers[message.action], "Unknown observer action");
    result.value = await handlers[message.action](message);
    result.ok = true;
  } catch (error) {
    result.ok = false;
    result.error =
      error.code === "ERR_ASSERTION"
        ? error.message.split("\n")[0]
        : "Observer action failed";
    result.errorName = error.name;
    if (typeof error.code === "string" && /^[A-Z0-9_]{1,64}$/.test(error.code))
      result.errorCode = error.code;
    if (["number", "boolean"].includes(typeof error.actual))
      result.actual = error.actual;
    if (["number", "boolean"].includes(typeof error.expected))
      result.expected = error.expected;
  }
  checks.push(result);
  await mkdir(root, { recursive: true });
  await writeFile(
    reportFile,
    JSON.stringify({ runId, head, checks }, null, 2) + "\n",
    { mode: 0o600 },
  );
  await writeFile(
    resolve(root, "observer-results.json"),
    JSON.stringify({ runId, reportFile }, null, 2) + "\n",
    { mode: 0o600 },
  );
  process.send?.(result);
  console.log(JSON.stringify(result));
  if (message.action === "finish") process.disconnect?.();
}
let queue = Promise.resolve();
process.on("message", (message) => {
  queue = queue.then(() => dispatch(message));
});
if (!process.send)
  throw new Error(
    "Start this memory-only observer with Node fork and an IPC channel",
  );
process.send({
  type: "observer-ready",
  pid: process.pid,
  head,
  caseNo: fixture.caseNo,
  runId,
  reportFile,
});
