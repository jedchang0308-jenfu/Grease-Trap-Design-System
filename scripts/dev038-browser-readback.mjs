import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";

// Supply the owner's isolated browser page. Its normal login context stays in memory.
// The receipt is the existing observer-created-case file. It contains caseGroupId.
export async function readGreaseFixtureId(receiptPath) {
  const receipt = JSON.parse(await readFile(receiptPath, "utf8"));
  assert.match(
    receipt.caseGroupId,
    /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i,
  );
  return receipt.caseGroupId;
}

function localOrigin(value) {
  const url = new URL(value);
  assert(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
  assert(["http:", "https:"].includes(url.protocol));
  return url.origin;
}

async function readCase(page, app, caseId, expectedActorId) {
  assert.equal(new URL(page.url()).origin, app);
  assert(expectedActorId, "Supply the isolated fixture's expected App actor");
  // Page fetch uses the browser's Secure cookie rules on loopback.
  const result = await page.evaluate(
    async ({ caseId, expectedActorId }) => {
      const get = (path) =>
        fetch(path, { cache: "no-store", redirect: "error" });
      const session = await get("/api/auth/session");
      const list = await get("/api/cases");
      const detail = await get("/api/cases/" + caseId);
      const actor = session.ok && (await session.json()).actor;
      const rows = list.ok && (await list.json());
      const record = detail.ok && (await detail.json());
      return {
        status: [session.status, list.status, detail.status],
        expectedActor: actor?.id === expectedActorId,
        listed:
          Array.isArray(rows) && rows.some((r) => r.case_group_id === caseId),
        sameCase: record?.case_group_id === caseId,
      };
    },
    { caseId, expectedActorId },
  );
  assert.deepEqual(result, {
    status: [200, 200, 200],
    expectedActor: true,
    listed: true,
    sameCase: true,
  });
  return result;
}

export async function verifyGreasePortalLaunch({
  portalPage,
  appOrigin,
  caseId,
  expectedActorId,
}) {
  const app = localOrigin(appOrigin);
  const portal = new URL(portalPage.url()).origin;
  if (portal !== "https://portal.example.invalid") localOrigin(portal);
  const menu = portalPage.getByRole("list", { name: "其他公司程式" });
  if (!(await menu.isVisible()))
    await portalPage.getByRole("button", { name: /其他/ }).click();
  const launch = menu.getByRole("link", { name: /油脂截留器計算系統/ });
  assert.equal(
    await launch.getAttribute("href"),
    "/api/apps/grease-trap/launch",
  );
  const context = portalPage.context();
  const stages = new Set();
  const observe = (request) => {
    const { origin, pathname } = new URL(request.url());
    if (origin === portal && pathname === "/api/sso/authorize")
      stages.add("authorize");
    if (origin === app && pathname === "/api/auth/jenfu-sso/start")
      stages.add("start");
    if (origin === app && pathname === "/api/auth/jenfu-sso/callback")
      stages.add("callback");
  };
  context.on("request", observe);
  let page;
  try {
    const start = performance.now();
    [page] = await Promise.all([
      portalPage.waitForEvent("popup"),
      launch.click(),
    ]);
    await page.waitForURL(
      (url) => url.origin === app && url.pathname === "/cases",
    );
    const caseLink = page.locator(`a[href="/cases/${caseId}"]`).first();
    await caseLink.waitFor({ state: "visible" });
    const clickToCasesReadyMs = Math.round(performance.now() - start);
    assert.deepEqual([...stages].sort(), ["authorize", "callback", "start"]);
    const readback = await readCase(page, app, caseId, expectedActorId);
    await caseLink.click();
    await page.waitForURL(
      (url) => url.origin === app && url.pathname === "/cases/" + caseId,
    );
    await page.getByRole("button", { name: "登出本系統" }).waitFor();
    return { clickToCasesReadyMs, stages: [...stages], readback };
  } finally {
    context.off("request", observe);
    if (page) await page.close();
  }
}

export async function verifyGreaseBookmark({
  page,
  appOrigin,
  caseId,
  expectedActorId,
}) {
  const app = localOrigin(appOrigin);
  const destination = app + "/cases/" + caseId;
  await page.goto(destination);
  const login = page.getByRole("link", { name: "使用 Jenfu Platform 登入" });
  await login.waitFor();
  const callback = page.waitForResponse(
    (r) =>
      new URL(r.url()).origin === app &&
      new URL(r.url()).pathname === "/api/auth/jenfu-sso/callback",
  );
  const [response] = await Promise.all([callback, login.click()]);
  assert.equal(response.status(), 303);
  assert.equal(response.headers().location, "/cases/" + caseId);
  await page.waitForURL(destination);
  await page.getByRole("button", { name: "登出本系統" }).waitFor();
  return readCase(page, app, caseId, expectedActorId);
}
