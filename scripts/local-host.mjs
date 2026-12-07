import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build as viteBuild } from "vite";
import { build as bundle } from "esbuild";

const flags = process.argv.slice(2);
if (
  new Set(flags).size !== flags.length ||
  flags.some(
    (flag) => !["--integrated", "--prepare", "--adopt-existing"].includes(flag),
  ) ||
  (flags.includes("--integrated") && flags.length !== 1) ||
  (flags.includes("--adopt-existing") && !flags.includes("--prepare"))
)
  throw new Error(
    "使用 local:host、local:host -- --integrated、local:prepare [-- --adopt-existing]。",
  );
const target = flags.includes("--prepare")
  ? "prepare"
  : flags.includes("--integrated")
    ? "integrated"
    : "standalone";
if (!process.env.DATABASE_URL)
  throw new Error(
    "尚未設定本機案件庫。請先在 .grease-local.env 設定 DATABASE_URL，再執行 npm run local:prepare。",
  );
const parent = resolve("tmp");
await mkdir(parent, { recursive: true });
const output = await mkdtemp(join(parent, "local-host-"));
try {
  const server = join(output, "local-host.mjs");
  await bundle({
    entryPoints: ["server/local-host.ts"],
    outfile: server,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    alias: { "@": resolve("src") },
    define: { "import.meta.env.VITE_APP_MODE": JSON.stringify("platform") },
  });
  const ui = join(output, "ui");
  if (target !== "prepare") {
    await import("./prepare-report-fonts.mjs");
    await viteBuild({ mode: "platform", build: { outDir: ui } });
  }
  const { runLocal } = await import(pathToFileURL(server).href);
  await runLocal(target, ui, {
    adoptExisting: flags.includes("--adopt-existing"),
  });
} finally {
  await rm(output, { recursive: true, force: true });
}
