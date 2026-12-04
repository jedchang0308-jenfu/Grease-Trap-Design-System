import { createRequire } from "node:module";
import { appendFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";

// Task-only preload. It records counts and hashes, never SQL parameters or credentials.
const filename = process.env.GREASE_TRACE_FILE;
if (filename && process.env.GREASE_TRAP_ENVIRONMENT === "local") {
  const origin = new URL(process.env.APP_ORIGIN).origin;
  const record = (value) =>
    appendFileSync(
      filename,
      JSON.stringify({ pid: process.pid, at: Date.now(), origin, ...value }) +
        "\n",
      { mode: 0o600 },
    );
  const hash = (value) => createHash("sha256").update(value).digest("hex");
  const pg = createRequire(new URL("../package.json", import.meta.url))("pg");
  const query = pg.Client.prototype.query;
  pg.Client.prototype.query = function (...args) {
    const sql = typeof args[0] === "string" ? args[0] : args[0]?.text;
    if (typeof sql === "string") {
      const upstream = /(?:orgmaster|platform)_contract\s*\./i.test(sql);
      record({
        kind: /\bFROM\s+orgmaster_contract\.read_grease_trap_grant_v1\s*\(/i.test(
          sql,
        )
          ? "effective-authority"
          : upstream
            ? "upstream-sql"
            : "local-sql",
        sqlSha256: hash(sql),
      });
    }
    return Reflect.apply(query, this, args);
  };
  const fetch = globalThis.fetch;
  globalThis.fetch = function (input, init) {
    const url = new URL(
      typeof input === "string" || input instanceof URL ? input : input.url,
    );
    const kind = url.origin === origin ? "self-http" : "upstream-http";
    const destination = {
      destinationOrigin: url.origin,
      pathSha256: hash(url.pathname),
    };
    record({ kind, ...destination });
    return Reflect.apply(fetch, this, [input, init]).then(
      (response) => {
        record({
          kind: kind + "-response",
          status: response.status,
          ...destination,
        });
        return response;
      },
      (error) => {
        record({ kind: "http-failure", errorName: error.name, ...destination });
        throw error;
      },
    );
  };
  record({
    kind: "instrumentation-ready",
    instrumentationSha256: hash(readFileSync(new URL(import.meta.url))),
    productSources: Object.fromEntries(
      [
        "server/app.ts",
        "server/auth/session.ts",
        "server/auth/sso.ts",
        "server/cases/postgres-case-store.ts",
      ].map((file) => [
        file,
        hash(readFileSync(new URL("../" + file, import.meta.url))),
      ]),
    ),
  });
}
