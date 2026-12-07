import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { importOptions } from "./local-import-options.mjs";
const options = importOptions(process.argv.slice(2));
await mkdir("tmp", { recursive: true });
const output = await mkdtemp(resolve("tmp/local-import-"));
try {
  const runner = join(output, "runner.mjs");
  await build({
    entryPoints: ["server/local-import-runner.ts"],
    outfile: runner,
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    alias: { "@": resolve("src") },
    define: { "import.meta.env.VITE_APP_MODE": JSON.stringify("platform") },
  });
  const { runLegacyJsonImport } = await import(pathToFileURL(runner).href);
  console.log(JSON.stringify(await runLegacyJsonImport(options)));
} finally {
  await rm(output, { recursive: true, force: true });
}
