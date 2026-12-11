import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, sep, extname } from "node:path";
import type { Pool } from "pg";
import { AppProblem } from "../src/application/problem";
import { routeCaseRequest } from "./cases/http";
import {
  beginLogin,
  callbackPath,
  cookie,
  exchangeCode,
  matchCallback,
  readCookie,
  sessionCookie,
  transactionCookie,
  type SsoConfig,
} from "./auth/sso";
import {
  createSession,
  endSession,
  httpError,
  sessionActor,
  transaction,
} from "./auth/session";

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
async function bodyOf(req: IncomingMessage) {
  if (req.headers["content-type"]?.split(";")[0] !== "application/json")
    throw httpError(415, "需要 JSON 格式。");
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 1024 * 1024) throw httpError(413, "請求超過大小限制。");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw httpError(400, "無法解析請求。");
  }
}
function redirect(res: ServerResponse, location: string) {
  res.writeHead(303, { Location: location });
  res.end();
}
function json(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(value));
}
export function createApp(
  pool: Pool,
  config: SsoConfig,
  staticDir: string,
  exchange = exchangeCode,
) {
  const root = resolve(staticDir);
  return createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "same-origin");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    try {
      const url = new URL(req.url ?? "/", config.appOrigin);
      if (url.origin !== config.appOrigin)
        throw httpError(400, "無效的目的地。");
      const path = url.pathname;
      const method = req.method ?? "";
      if (
        !["GET", "HEAD"].includes(method) &&
        req.headers.origin !== config.appOrigin
      )
        throw httpError(403, "請由本系統送出操作。");
      const token = readCookie(req.headers.cookie, sessionCookie);
      if (path === "/api/auth/jenfu-sso/start" && method === "GET") {
        const next = beginLogin(config, url.searchParams.get("returnTo"));
        res.setHeader("Set-Cookie", next.cookie);
        return redirect(res, next.target);
      }
      if (path === callbackPath && method === "GET") {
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
            createSession(db, proof, token),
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
        await transaction(pool, (db) => endSession(db, token));
        res.setHeader("Set-Cookie", [
          cookie(sessionCookie, "", 0),
          cookie(transactionCookie, "", 0),
        ]);
        return redirect(res, "/");
      }
      if (path === "/api/auth/session" && method === "GET") {
        return json(res, 200, {
          actor: await transaction(pool, (db) => sessionActor(db, token)),
        });
      }
      if (/^\/api\/cases(?:\/|$)/.test(path)) {
        const body = method === "GET" ? undefined : await bodyOf(req);
        const value = await transaction(pool, async (client) => {
          const actor = await sessionActor(client, token);
          // DEV-038 grants one shared set of operations to each admitted session.
          return routeCaseRequest({
            client,
            actor,
            method,
            pathname: path,
            searchParams: url.searchParams,
            body,
            requirePermission(operation) {
              if (!["read", "write", "delete"].includes(operation))
                throw httpError(403, "此操作未獲授權。");
            },
          });
        });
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
