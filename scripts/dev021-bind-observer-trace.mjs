import { readFile, writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";

const root = resolve(
  process.env.GREASE_VERIFICATION_ROOT ??
    "output/local-data/dev021-combination",
);
const envFile = resolve(root, "integrated-env.json");
const env = JSON.parse(await readFile(envFile, "utf8"));
if (
  env.GREASE_TRAP_ENVIRONMENT !== "local" ||
  env.APP_ORIGIN !== "http://127.0.0.1:12070"
)
  throw new Error("Expected this task's exact local integrated binding");
await mkdir(root, { recursive: true });
const preload = resolve("scripts/dev021-query-trace.mjs");
const option = "--import=" + pathToFileURL(preload).href;
const previous = env.NODE_OPTIONS ?? "";
env.NODE_OPTIONS = previous.includes(option)
  ? previous
  : [previous, option].filter(Boolean).join(" ");
env.GREASE_TRACE_FILE = resolve(root, "query-trace.jsonl");
await writeFile(envFile, JSON.stringify(env, null, 2) + "\n", { mode: 0o600 });
await writeFile(
  resolve(root, "integrated.env"),
  Object.entries(env)
    .map(
      ([key, value]) =>
        key + "=" + JSON.stringify(String(value).replaceAll("\\", "/")),
    )
    .join("\n") + "\n",
  { mode: 0o600 },
);
const receipt = {
  environmentFile: envFile,
  preload,
  preloadSha256: createHash("sha256")
    .update(await readFile(preload))
    .digest("hex"),
  traceFile: env.GREASE_TRACE_FILE,
  requiresCoordinatorColdStart: true,
  observer: resolve("scripts/dev021-grease-observer.mjs"),
};
await writeFile(
  resolve(root, "observer-instrumentation.json"),
  JSON.stringify(receipt, null, 2) + "\n",
  { mode: 0o600 },
);
console.log(JSON.stringify(receipt, null, 2));
