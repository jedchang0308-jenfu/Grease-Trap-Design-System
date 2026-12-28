import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import type { Pool } from "pg";
import { AppProblem } from "../src/application/problem";
import { routeCaseOperation } from "./cases/operation";
import {
  beginLogin,
  callbackPath,
  cookie,
  exchangeCode,
  matchCallback,
  readCookie,
  cookieNames,
  digest,
  safeReturn,
  type SsoConfig,
} from "./auth/sso";
import {
  createSession,
  endSession,
  localLogin,
  httpError,
  localPersistentCookieSeconds,
  localSessionPolicyVersion,
  sessionActor,
  transaction,
} from "./auth/session";

import { localLoginPage } from "./auth/local-login";

const mime: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".pdf": "application/pdf",
  ".woff2": "font/woff2",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};
async function readBody(req: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > limit) throw httpError(413, "請求超過大小限制。");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
async function bodyOf(req: IncomingMessage) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw httpError(415, "需要 JSON 格式。");
  const raw = await readBody(req, 1024 * 1024);
  try {
    return JSON.parse(raw);
  } catch {
    throw httpError(400, "無法解析請求。");
  }
}
function redirect(res: ServerResponse, location: string) {
  res.writeHead(303, { Location: location });
  res.end();
}
function json(res: ServerResponse, status: number, value: unknown) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}
export function createApp(
  pool: Pool,
  config: SsoConfig,
  staticDir: string,
  exchange = exchangeCode,
  ready = () => true,
) {
  const root = resolve(staticDir);
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    try {
      if (!ready()) throw httpError(503, "正在連接本機案件庫。");
      const url = new URL(req.url ?? "/", config.appOrigin);
      if (url.origin !== config.appOrigin)
        throw httpError(400, "無效的目的地。");
      if (config.local && req.headers.host !== url.host)
        throw httpError(400, "本機入口與啟動設定不符。");
      const path = url.pathname;
      const method = req.method ?? "";
      if (path === "/api/service-status" && method === "GET") {
        const notice = (
          await pool.query(
            "SELECT event_id,scope,starts_at,updated_at,expires_at FROM grease_trap_core.release_notice WHERE expires_at > CURRENT_TIMESTAMP",
          )
        ).rows[0];
        const now = Date.now();
        if (notice) {
          res.setHeader("Retry-After", "15");
          if (notice.starts_at.getTime() <= now)
            return json(res, 503, { code: "STATUS_UNCONFIRMED" });
          return json(res, 200, {
            version: 1,
            state: "scheduled",
            scope: notice.scope,
            eventId: notice.event_id,
            startsAt: notice.starts_at,
            updatedAt: notice.updated_at,
            expiresAt: notice.expires_at,
          });
        }
        return json(res, 200, {
          version: 1,
          state: "ready",
          scope: "all",
          eventId: "grease-serving",
          updatedAt: new Date(now).toISOString(),
          expiresAt: new Date(now + 90000).toISOString(),
        });
      }
      res.setHeader("X-Grease-Login-Mode", config.local?.mode ?? "integrated");
      if (
        !["GET", "HEAD"].includes(method) &&
        req.headers.origin !== config.appOrigin
      )
        throw httpError(403, "請由本系統送出操作。");
      const mode = config.local?.mode ?? "integrated";
      const { session: sessionCookie, transaction: transactionCookie } =
        cookieNames(config);
      const token = readCookie(req.headers.cookie, sessionCookie);
      if (mode === "standalone" && path === "/login" && method === "GET") {
        const page = await localLoginPage(
          pool,
          url.searchParams.get("returnTo"),
        );
        res.writeHead(200, { "Content-Type": mime[".html"] });
        return res.end(page);
      }
      if (
        mode === "standalone" &&
        path === "/api/auth/local/login" &&
        method === "POST"
      ) {
        if (
          req.headers["content-type"]?.split(";")[0] !==
          "application/x-www-form-urlencoded"
        )
          throw httpError(415, "需要登入表單。");
        const form = new URLSearchParams(await readBody(req, 2048));
        if (
          form.getAll("person").length !== 1 ||
          [...form.keys()].some((key) => !["person", "returnTo"].includes(key))
        )
          throw httpError(400, "無效的登入表單。");
        if (token) await transaction(pool, (db) => endSession(db, token, mode));
        const session = await transaction(pool, (db) =>
          localLogin(db, form.get("person")!, ""),
        );
        res.setHeader(
          "Set-Cookie",
          cookie(sessionCookie, session.value, session.seconds),
        );
        return redirect(res, safeReturn(form.get("returnTo")));
      }
      if (
        mode === "integrated" &&
        path === "/api/auth/jenfu-sso/start" &&
        method === "GET"
      ) {
        const next = beginLogin(config, url.searchParams.get("returnTo"));
        res.setHeader("Set-Cookie", next.cookie);
        return redirect(res, next.target);
      }
      if (mode === "integrated" && path === callbackPath && method === "GET") {
        const tx = matchCallback(
          config,
          readCookie(req.headers.cookie, transactionCookie),
          url.searchParams,
        );
        if (!tx) return redirect(res, "/login");
        const clear = cookie(transactionCookie, "", 0);
        res.setHeader("Set-Cookie", clear);
        if (
          url.searchParams.has("error") ||
          url.searchParams.getAll("code").length !== 1
        )
          return redirect(res, "/login");
        try {
          const proof = await exchange(
            config,
            url.searchParams.get("code")!,
            tx.verifier,
          );
          const session = await transaction(pool, (db) =>
            createSession(db, proof, token, Boolean(config.local)),
          );
          res.setHeader("Set-Cookie", [
            clear,
            cookie(sessionCookie, session.value, session.seconds),
          ]);
        } catch {
          return redirect(res, "/login");
        }
        return redirect(res, tx.returnTo);
      }
      if (path === "/login" && method === "GET") {
        res.writeHead(200, { "Content-Type": mime[".html"] });
        return res.end(
          '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>登入油脂截留器計算系統</title><main><h1>登入未完成</h1><p>請確認帳號具備本應用資格，或重新開始登入。</p><a href="/api/auth/jenfu-sso/start">重新使用 Jenfu Platform 登入</a></main></html>',
        );
      }
      if (path === "/api/auth/logout" && method === "POST") {
        await transaction(pool, (db) => endSession(db, token, mode));
        res.setHeader("Set-Cookie", [
          cookie(sessionCookie, "", 0),
          cookie(transactionCookie, "", 0),
        ]);
        return redirect(res, "/");
      }
      if (path === "/api/auth/session" && method === "GET") {
        res.setHeader("X-Grease-Login-Mode", mode);
        const actor = await transaction(pool, (db) =>
          sessionActor(db, token, config.local?.mode),
        );
        if (
          actor.persistenceMode === "local-unbounded" &&
          req.headers["x-jenfu-session-probe"] !== "1"
        )
          res.setHeader(
            "Set-Cookie",
            cookie(sessionCookie, token, localPersistentCookieSeconds),
          );
        return json(res, 200, {
          actor,
          session: {
            expiresAt: actor.expiresAt,
            persistence: actor.persistenceMode,
            ...(actor.persistenceMode === "local-unbounded"
              ? { policyVersion: localSessionPolicyVersion }
              : {}),
          },
        });
      }
      if (/^\/api\/cases(?:\/|$)/.test(path)) {
        const body = method === "GET" ? undefined : await bodyOf(req);
        const value = await transaction(pool, async (client) => {
          const actor = await sessionActor(client, token, config.local?.mode);
          // A tab can outlive the identity which rendered its draft.
          const expected = req.headers["x-grease-actor"];
          if (
            expected !== undefined &&
            expected !== encodeURIComponent(actor.id)
          )
            throw httpError(401, "登入身分已變更，請重新確認。");
          if (
            actor.persistenceMode === "local-unbounded" &&
            req.headers["x-jenfu-session-probe"] !== "1"
          )
            res.setHeader(
              "Set-Cookie",
              cookie(sessionCookie, token, localPersistentCookieSeconds),
            );
          const result = await routeCaseOperation(
            {
              client,
              actor,
              method,
              pathname: path,
              searchParams: url.searchParams,
              body,
              async requirePermission(operation) {
                if (!actor.caseAccess)
                  throw httpError(403, "需要油脂截留器應用資格。");
                if (operation !== "read")
                  await client.query(
                    "SELECT set_config('grease.actor',$1,true),set_config('grease.source',$2,true),set_config('grease.issuer',$3,true)",
                    [actor.id, actor.source, actor.issuer ?? ""],
                  );
              },
            },
            actor.source,
            actor.issuer ?? "",
          );
          // READ COMMITTED observes logout during report generation or a write.
          if (config.local?.mode !== "standalone")
            await sessionActor(client, token, config.local?.mode);
          return result;
        });
        if (
          method === "GET" &&
          path === "/api/cases" &&
          url.searchParams.get("view") === "summary-v1"
        ) {
          const tag = '"' + digest(JSON.stringify(value)) + '"';
          res.setHeader("ETag", tag);
          if (req.headers["if-none-match"] === tag) {
            res.writeHead(304);
            return res.end();
          }
        }
        const completed =
          /^\/api\/cases\/operations\/([a-f0-9-]{36})\/cases(?:\/|$)/.exec(
            path,
          );
        if (completed)
          res.setHeader("X-Grease-Committed-Operation", completed[1]);
        return json(res, 200, value);
      }
      if (!["GET", "HEAD"].includes(method) || path.startsWith("/api/"))
        throw httpError(404, "找不到此服務。");
      const route = /^\/(?:$|cases(?:\/|$)|rules$)/.test(path);
      const filename = route
        ? resolve(root, "index.html")
        : resolve(root, "." + decodeURIComponent(path));
      if (
        !filename.startsWith(root + sep) ||
        !mime[extname(filename)] ||
        filename.includes("\0")
      )
        throw httpError(404, "找不到此檔案。");
      let bytes: Buffer;
      try {
        bytes = await readFile(filename);
      } catch {
        throw httpError(404, "找不到此檔案。");
      }
      if (/^\/assets\/[\w.-]+-[\w-]{8,}\.(?:js|css)$/.test(path))
        res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.writeHead(200, {
        "Content-Type": mime[extname(filename)],
        "Content-Length": bytes.length,
      });
      res.end(method === "HEAD" ? undefined : bytes);
    } catch (error) {
      if (error instanceof AppProblem) {
        const code = error.details.code;
        return json(
          res,
          code === "CASE_NOT_FOUND"
            ? 404
            : /VERSION|CONFLICT|STATE|LIFECYCLE/.test(code)
              ? 409
              : 400,
          error.details,
        );
      }
      const status =
        error instanceof Error &&
        "status" in error &&
        typeof error.status === "number"
          ? error.status
          : 503;
      json(res, status, {
        code: "HTTP_" + status,
        userMessage:
          status < 500 && error instanceof Error
            ? error.message
            : "服務暫時無法連線，請稍後再試。",
      });
    }
  });
}
